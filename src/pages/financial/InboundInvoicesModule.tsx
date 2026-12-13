import React, { useState, useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  InboundInvoiceModel,
  UnitModel,
  InboundInvoiceItemDesmembramento,
  ProductModel,
  NfeItemLinkModel,
} from '@/types/erp'
import {
  getAllNfeItemLinks,
  findMatchingLink,
  saveNfeItemLink,
  deleteNfeItemLink,
  normalizeItemText,
} from '@/services/nfeItemLinkService'
import { ProductPickerInline } from '@/components/products/ProductPickerInline'
import { formatCurrency, formatDate, formatCPFCNPJ, formatCEP } from '@/lib/formatters'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  FileUp,
  Upload,
  ShieldAlert,
  ArrowDownLeft,
  Eye,
  CreditCard,
  Split,
  Plus,
  Trash2,
  PackageOpen,
  Info,
  Link2,
  Unlink,
  Edit2,
  CheckCircle2,
  Sparkles,
  Calendar,
  AlertTriangle,
  Save,
  PackagePlus,
  Loader2,
  FileText,
  AlertCircle,
  FolderOpen,
} from 'lucide-react'
import { ExpenseModel, getNextSequence } from '@/types/erp'
import {
  downloadNfeXml,
  fetchAndPopulateInboundInvoiceItems,
  parseNfeXmlContent,
} from '@/services/receivedInvoicesService'
import { syncInboundPurchaseExpense } from '@/services/servicePaymentService'
import { ensureSupplierFromNfe } from '@/services/supplierService'
import {
  ServiceInvoicePayDialog,
  type ServiceInvoicePayTarget,
} from '@/components/financial/ServiceInvoicePayDialog'
import {
  ServiceInvoiceScheduleDialog,
  type ServiceInvoiceScheduleTarget,
} from '@/components/financial/ServiceInvoiceScheduleDialog'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { revertInboundServicePayment } from '@/services/servicePaymentService'
import { useAuth } from '@/contexts/AuthContext'
import {
  ProjectAllocationSection,
  emptyProjectAllocationConfig,
  validateProjectAllocation,
  applyProjectAllocations,
  type ProjectAllocationConfig,
} from '@/components/financial/ProjectAllocationSection'

interface ParsedItemWithForm {
  codigo: string
  descricao: string
  nome_personalizado?: string
  produto_id?: string
  produto_codigo?: string
  produto_nome?: string
  vinculo_automatico?: boolean
  link_id?: string
  ncm?: string
  cfop?: string
  unidade?: string
  quantidade: number
  preco_unitario: number
  subtotal: number
  movimentar_estoque: boolean
  desmembramento: {
    ativo: boolean
    fator_conversao: number
    unidade_destino: string
    quantidade_final: number
  }
}

export default function InboundInvoicesModule() {
  const location = useLocation()
  const { user, hasPermission } = useAuth()
  const [invoices, setInvoices] = useState<InboundInvoiceModel[]>([])
  const [units, setUnits] = useState<UnitModel[]>([])
  const [catalogProducts, setCatalogProducts] = useState<ProductModel[]>([])
  const [cachedLinks, setCachedLinks] = useState<NfeItemLinkModel[]>([])
  const [expensesByInvoice, setExpensesByInvoice] = useState<
    Record<string, { total: number; pendentes: number; pagas: number }>
  >({})
  const [loading, setLoading] = useState(true)
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [manualEntryDialogOpen, setManualEntryDialogOpen] = useState(false)
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [selectedInvoice, setSelectedInvoice] = useState<InboundInvoiceModel | null>(null)
  const [importing, setImporting] = useState(false)
  const [dontTrackStock, setDontTrackStock] = useState(false)
  const { toast } = useToast()

  // Diálogo de Vincular ao Catálogo
  const [linkDialogOpen, setLinkDialogOpen] = useState(false)
  const [linkItemIndex, setLinkItemIndex] = useState<number | null>(null)
  const [selectedCatalogProductId, setSelectedCatalogProductId] = useState<string>('')
  const [savingLink, setSavingLink] = useState(false)

  // Diálogo de Alterar Nome do Item
  const [editNameDialogOpen, setEditNameDialogOpen] = useState(false)
  const [editNameItemIndex, setEditNameItemIndex] = useState<number | null>(null)
  const [tempEditedName, setTempEditedName] = useState<string>('')
  const [savePreferenceForFuture, setSavePreferenceForFuture] = useState<boolean>(true)

  // Diálogo de Revisar Vencimentos (Parcelas / Contas a Pagar)
  const [installmentsDialogOpen, setInstallmentsDialogOpen] = useState(false)
  const [invoiceForInstallments, setInvoiceForInstallments] = useState<InboundInvoiceModel | null>(
    null,
  )
  const [installmentsList, setInstallmentsList] = useState<ExpenseModel[]>([])
  const [loadingInstallments, setLoadingInstallments] = useState(false)
  const [savingInstallmentId, setSavingInstallmentId] = useState<string | null>(null)
  const [deleteInstallmentConfirmId, setDeleteInstallmentConfirmId] = useState<string | null>(null)

  // Diálogos de pagamento de notas de serviço
  const [payTarget, setPayTarget] = useState<ServiceInvoicePayTarget | null>(null)
  const [payDialogOpen, setPayDialogOpen] = useState(false)
  const [scheduleTarget, setScheduleTarget] = useState<ServiceInvoiceScheduleTarget | null>(null)
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false)
  const [fetchingItemsId, setFetchingItemsId] = useState<string | null>(null)

  // Alocação de custo a projeto/obra (nota inteira ou por item)
  const [allocConfig, setAllocConfig] = useState<ProjectAllocationConfig>(
    emptyProjectAllocationConfig(),
  )
  const resetAllocConfig = () => setAllocConfig(emptyProjectAllocationConfig())

  // Abrir diálogo de vínculo
  const handleOpenLinkDialog = (itemIdx: number) => {
    if (!parsedData) return
    const it = parsedData.itens[itemIdx]
    setLinkItemIndex(itemIdx)
    setSelectedCatalogProductId(it.produto_id || '')
    setLinkDialogOpen(true)
  }

  // Confirmar vínculo com catálogo e salvar persistência se aplicável
  const handleConfirmLink = async (targetProductId?: string) => {
    try {
      if (
        linkItemIndex === null ||
        !parsedData ||
        !parsedData.itens ||
        !parsedData.itens[linkItemIndex]
      ) {
        toast({
          title: 'Item não localizado',
          description: 'Não foi possível identificar o item selecionado para vinculação.',
          variant: 'destructive',
        })
        return
      }

      const it = parsedData.itens[linkItemIndex]
      const prodIdToLink = targetProductId || selectedCatalogProductId
      if (!prodIdToLink) {
        toast({
          title: 'Selecione um produto',
          description: 'Escolha um item do catálogo para vincular.',
          variant: 'destructive',
        })
        return
      }

      const prod = catalogProducts.find((p) => p.id === prodIdToLink)
      if (!prod) {
        toast({
          title: 'Produto não encontrado',
          description: 'O produto selecionado não foi encontrado no catálogo ativo.',
          variant: 'destructive',
        })
        return
      }

      setSavingLink(true)

      // Salva vínculo persistente na collection nfe_item_links (fornecedor + código + descrição)
      const saved = await saveNfeItemLink({
        supplierCnpj: parsedData.emitente_cnpj,
        supplierProductCode: it.codigo,
        supplierDescription: it.descricao,
        ncm: it.ncm,
        productId: prod.id,
        customName: it.nome_personalizado || '',
      })

      // Atualizar cache de links se possível
      try {
        const updatedLinks = await getAllNfeItemLinks()
        setCachedLinks(updatedLinks)
      } catch (cacheErr) {
        console.warn('Erro ao atualizar cache de links:', cacheErr)
      }

      // Atualizar o item da nota atual (produto_id, produto_nome, produto_codigo, vinculo_automatico=false)
      const updatedItens = [...parsedData.itens]
      updatedItens[linkItemIndex] = {
        ...it,
        produto_id: prod.id,
        produto_codigo: prod.codigo,
        produto_nome: prod.nome,
        vinculo_automatico: false,
        link_id: saved?.id || it.link_id,
      }

      setParsedData({
        ...parsedData,
        itens: updatedItens,
      })

      setLinkDialogOpen(false)
      setLinkItemIndex(null)
      setSelectedCatalogProductId('')

      toast({
        title: 'Vínculo salvo com sucesso!',
        description: `O item "${it.descricao}" agora está vinculado a "${prod.nome}". Próximas notas deste fornecedor serão reconhecidas automaticamente.`,
      })
    } catch (err: any) {
      console.error('Erro ao salvar vínculo:', err)
      toast({
        title: 'Erro ao salvar vínculo',
        description: err?.message || 'Falha ao gravar na collection nfe_item_links',
        variant: 'destructive',
      })
    } finally {
      setSavingLink(false)
    }
  }

  // Desvincular item (remover da tela e deletar da persistência se houver)
  const handleUnlinkItem = async (itemIdx: number) => {
    if (!parsedData) return
    const it = parsedData.itens[itemIdx]

    if (it.link_id) {
      try {
        await deleteNfeItemLink(it.link_id)
        const updatedLinks = await getAllNfeItemLinks()
        setCachedLinks(updatedLinks)
      } catch (err) {
        console.error('Erro ao remover vínculo persistido:', err)
      }
    }

    const updatedItens = [...parsedData.itens]
    updatedItens[itemIdx] = {
      ...it,
      produto_id: undefined,
      produto_codigo: undefined,
      produto_nome: undefined,
      vinculo_automatico: false,
      link_id: undefined,
    }

    setParsedData({
      ...parsedData,
      itens: updatedItens,
    })

    toast({
      title: 'Item desvinculado',
      description: 'O vínculo com o catálogo foi removido deste item.',
    })
  }

  // Abrir diálogo de editar nome
  const handleOpenEditName = (itemIdx: number) => {
    if (!parsedData) return
    const it = parsedData.itens[itemIdx]
    setEditNameItemIndex(itemIdx)
    setTempEditedName(it.nome_personalizado || it.descricao)
    setSavePreferenceForFuture(true)
    setEditNameDialogOpen(true)
  }

  // Confirmar edição de nome
  const handleConfirmEditName = async () => {
    try {
      if (
        editNameItemIndex === null ||
        !parsedData ||
        !parsedData.itens ||
        !parsedData.itens[editNameItemIndex]
      ) {
        toast({
          title: 'Item não localizado',
          description: 'Não foi possível identificar o item para alteração de nome.',
          variant: 'destructive',
        })
        return
      }

      const it = parsedData.itens[editNameItemIndex]
      const trimmed = tempEditedName.trim()

      if (!trimmed) {
        toast({
          title: 'Nome inválido',
          description: 'Informe um nome descritivo para o item.',
          variant: 'destructive',
        })
        return
      }

      const updatedItens = [...parsedData.itens]
      updatedItens[editNameItemIndex] = {
        ...it,
        nome_personalizado: trimmed,
      }

      setParsedData({
        ...parsedData,
        itens: updatedItens,
      })

      // Se a nota já tem id persistido no PocketBase (ou localizamos pela chave de acesso),
      // atualizamos itens_json imediatamente no banco para não perder ao fechar ou reabrir
      let invoiceIdToUpdate = parsedData.id
      if (!invoiceIdToUpdate && parsedData.chave_acesso) {
        const foundLocal = invoices.find((inv) => inv.chave_acesso === parsedData.chave_acesso)
        if (foundLocal?.id) {
          invoiceIdToUpdate = foundLocal.id
        }
      }

      if (invoiceIdToUpdate) {
        try {
          await pb.collection('inbound_invoices').update(invoiceIdToUpdate, {
            itens_json: updatedItens,
          })
          // Atualiza estado local de notas
          setInvoices((prev) =>
            prev.map((inv) =>
              inv.id === invoiceIdToUpdate ? { ...inv, itens_json: updatedItens } : inv,
            ),
          )
        } catch (pbErr) {
          console.error('Erro ao persistir itens_json da nota:', pbErr)
        }
      }

      // Salvar vínculo permanente em nfe_item_links para que o nome não volte ao reabrir conferência
      try {
        await saveNfeItemLink({
          supplierCnpj: parsedData.emitente_cnpj,
          supplierProductCode: it.codigo,
          supplierDescription: it.descricao,
          ncm: it.ncm,
          productId: it.produto_id,
          customName: trimmed,
        })
        const updatedLinks = await getAllNfeItemLinks()
        setCachedLinks(updatedLinks)
      } catch (err) {
        console.error('Erro ao salvar preferência de nome no vínculo:', err)
      }

      setEditNameDialogOpen(false)
      setEditNameItemIndex(null)
      toast({
        title: 'Nome atualizado!',
        description: `O item entrará com o nome "${trimmed}".`,
      })
    } catch (err: any) {
      console.error('Erro ao alterar nome:', err)
      toast({
        title: 'Erro ao alterar nome',
        description: err?.message || 'Falha ao aplicar nome do item.',
        variant: 'destructive',
      })
    }
  }

  // Condições de pagamento
  const [paymentMode, setPaymentMode] = useState<'a_vista' | 'parcelado'>('a_vista')
  const [numInstallments, setNumInstallments] = useState(1)
  const [firstDueDate, setFirstDueDate] = useState<string>('')
  const [customPayableAmount, setCustomPayableAmount] = useState<number>(0)
  const [isManualAmountEdited, setIsManualAmountEdited] = useState(false)
  const [isManualCommercialEdited, setIsManualCommercialEdited] = useState(false)
  const [paymentMethodName, setPaymentMethodName] = useState<
    'Boleto' | 'Pix' | 'Transferencia' | 'Cartao' | 'Dinheiro'
  >('Boleto')
  const [xmlInstallments, setXmlInstallments] = useState<
    Array<{ numero: string | number; vencimento: string; valor: number }>
  >([])

  // Arquivo XML e itens parseados
  const [xmlContent, setXmlContent] = useState<string>('')
  // ID da nota já existente carregada na conferência (reconferência de nota importada antes)
  const [existingInvoiceId, setExistingInvoiceId] = useState<string>('')
  const [parsedData, setParsedData] = useState<{
    id?: string
    chave_acesso: string
    numero_nota: string
    serie: string
    emitente_nome: string
    emitente_cnpj: string
    emitente_ie?: string
    emitente_fantasia?: string
    emitente_logradouro?: string
    emitente_numero?: string
    emitente_complemento?: string
    emitente_bairro?: string
    emitente_cidade?: string
    emitente_uf?: string
    emitente_cep?: string
    emitente_telefone?: string
    destinatario_cnpj: string
    data_emissao: string
    data_entrada: string
    valor_total: number
    valor_produtos: number
    origem?: 'Upload XML Manual' | 'Digitação Manual'
    itens: ParsedItemWithForm[]
    installments?: Array<{ numero: string | number; vencimento: string; valor: number }>
    forma_pagamento_sugerida?: string
    condicao_pagamento_tipo?: 'a_vista' | 'parcelado'
  } | null>(null)

  // Item sob edição de desmembramento no modal
  const [desmembramentoItemIndex, setDesmembramentoItemIndex] = useState<number | null>(null)
  const [desmembramentoForm, setDesmembramentoForm] = useState<{
    ativo: boolean
    fator_conversao: number
    unidade_destino: string
  }>({
    ativo: false,
    fator_conversao: 1,
    unidade_destino: 'un',
  })

  // Formulário de Entrada Manual
  const [manualNotaForm, setManualNotaForm] = useState({
    numero_nota: '',
    serie: '1',
    emitente_nome: '',
    emitente_cnpj: '',
    data_emissao: new Date().toISOString().split('T')[0],
  })
  const [manualItems, setManualItems] = useState<ParsedItemWithForm[]>([
    {
      codigo: 'ITEM-1',
      descricao: '',
      unidade: 'un',
      quantidade: 1,
      preco_unitario: 0,
      subtotal: 0,
      movimentar_estoque: true,
      desmembramento: {
        ativo: false,
        fator_conversao: 1,
        unidade_destino: 'un',
        quantidade_final: 1,
      },
    },
  ])

  // Abrir diálogo de Revisar Vencimentos (Parcelas vinculadas à NF-e)
  const handleOpenInstallmentsDialog = async (invoice: InboundInvoiceModel) => {
    setInvoiceForInstallments(invoice)
    setInstallmentsDialogOpen(true)
    setLoadingInstallments(true)
    setDeleteInstallmentConfirmId(null)
    try {
      const records = await pb.collection('expenses').getFullList<ExpenseModel>({
        filter: `link_nota_entrada = "${invoice.id}" || (numero_nota = "${invoice.numero_nota}" && fornecedor ~ "${invoice.emitente_nome.slice(0, 15)}")`,
        sort: 'data,descricao',
      })
      setInstallmentsList(records)
    } catch (err: any) {
      console.error('Erro ao carregar parcelas da nota:', err)
      toast({
        title: 'Erro ao carregar parcelas',
        description: err?.message || 'Falha ao buscar lançamentos em Contas a Pagar.',
        variant: 'destructive',
      })
      setInstallmentsList([])
    } finally {
      setLoadingInstallments(false)
    }
  }

  // Atualizar campo em memória de uma parcela
  const handleUpdateInstallmentField = (id: string, field: keyof ExpenseModel, value: any) => {
    setInstallmentsList((prev) =>
      prev.map((item) => (item.id === id ? { ...item, [field]: value } : item)),
    )
  }

  // Salvar uma parcela editada diretamente no PocketBase
  const handleSaveInstallment = async (installment: ExpenseModel) => {
    try {
      setSavingInstallmentId(installment.id)
      const safeData = installment.data && installment.data.trim() ? installment.data.trim() : null
      await pb.collection('expenses').update(installment.id, {
        descricao: installment.descricao,
        data: safeData,
        valor: Number(installment.valor) || 0,
        forma_pagamento: installment.forma_pagamento || 'Boleto',
        status: installment.status || 'Pendente',
      })
      toast({
        title: 'Parcela atualizada!',
        description: `Vencimento e valor de "${installment.descricao}" salvos com sucesso.`,
      })
    } catch (err: any) {
      console.error('Erro ao salvar parcela:', err)
      toast({
        title: 'Erro ao salvar',
        description: err?.message || 'Não foi possível atualizar a parcela.',
        variant: 'destructive',
      })
    } finally {
      setSavingInstallmentId(null)
    }
  }

  // Adicionar uma nova parcela vinculada a esta nota
  const handleAddInstallment = async () => {
    if (!invoiceForInstallments) return
    try {
      setLoadingInstallments(true)
      const nextNum = installmentsList.length + 1
      const totalAtual = installmentsList.reduce((acc, p) => acc + (Number(p.valor) || 0), 0)
      const diferenca = Math.max(
        0,
        Number((invoiceForInstallments.valor_total - totalAtual).toFixed(2)),
      )
      const novoValor = diferenca > 0 ? diferenca : 0

      // Sugere vencimento 30 dias após a última ou hoje
      let nextDate = new Date()
      if (installmentsList.length > 0) {
        const lastDateStr = installmentsList[installmentsList.length - 1].data
        if (lastDateStr) {
          const parsed = new Date(lastDateStr)
          if (!isNaN(parsed.getTime())) {
            nextDate = new Date(parsed.getTime() + 30 * 24 * 60 * 60 * 1000)
          }
        }
      }
      const dataStr = nextDate.toISOString().slice(0, 10)

      const created = await pb.collection('expenses').create<ExpenseModel>({
        descricao: `NF-e ${invoiceForInstallments.numero_nota} - ${invoiceForInstallments.emitente_nome} (Parcela ${nextNum})`,
        fornecedor: invoiceForInstallments.emitente_nome,
        numero_nota: invoiceForInstallments.numero_nota,
        link_nota_entrada: invoiceForInstallments.id,
        categoria: 'Compras',
        forma_pagamento: 'Boleto',
        status: 'Pendente',
        valor: novoValor,
        data: dataStr,
        observacoes: `Contas a Pagar gerado pela entrada da NF-e ${invoiceForInstallments.numero_nota}. Emitente: ${invoiceForInstallments.emitente_nome}.`,
      })

      setInstallmentsList((prev) => [...prev, created])
      toast({
        title: 'Nova parcela adicionada!',
        description: `Parcela ${nextNum} criada com vencimento em ${formatDate(dataStr)}.`,
      })
    } catch (err: any) {
      console.error('Erro ao adicionar parcela:', err)
      toast({
        title: 'Erro ao criar parcela',
        description: err?.message || 'Falha ao salvar no contas a pagar.',
        variant: 'destructive',
      })
    } finally {
      setLoadingInstallments(false)
    }
  }

  // Excluir parcela vinculada
  const handleDeleteInstallment = async (installmentId: string) => {
    try {
      setLoadingInstallments(true)
      await pb.collection('expenses').delete(installmentId)
      setInstallmentsList((prev) => prev.filter((p) => p.id !== installmentId))
      setDeleteInstallmentConfirmId(null)
      toast({
        title: 'Parcela excluída',
        description: 'O lançamento foi removido do Contas a Pagar.',
      })
    } catch (err: any) {
      console.error('Erro ao excluir parcela:', err)
      toast({
        title: 'Erro ao excluir',
        description: err?.message || 'Não foi possível excluir a parcela.',
        variant: 'destructive',
      })
    } finally {
      setLoadingInstallments(false)
    }
  }

  // Carregar notas, unidades, produtos do catálogo e vínculos de NF-e salvos
  const loadData = async () => {
    try {
      setLoading(true)
      const [invRes, unitsRes, prodsRes, linksRes, expensesRes] = await Promise.all([
        pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
          sort: '-data_emissao',
        }),
        pb
          .collection('units')
          .getFullList<UnitModel>({
            sort: 'ordem,nome',
          })
          .catch(() => []),
        pb
          .collection('products')
          .getFullList<ProductModel>({
            sort: 'nome',
          })
          .catch(() => []),
        getAllNfeItemLinks().catch(() => []),
        pb
          .collection('expenses')
          .getFullList<{ id: string; link_nota_entrada?: string; status?: string; valor?: number }>(
            {
              filter: 'link_nota_entrada != ""',
              fields: 'id,link_nota_entrada,status,valor',
              requestKey: null,
            },
          )
          .catch(() => []),
      ])
      setInvoices(invRes)
      setUnits(unitsRes)
      setCatalogProducts(prodsRes)
      setCachedLinks(linksRes)

      const groupedExpenses: Record<string, { total: number; pendentes: number; pagas: number }> =
        {}
      for (const exp of expensesRes) {
        const linkId = exp.link_nota_entrada
        if (!linkId) continue
        if (!groupedExpenses[linkId]) {
          groupedExpenses[linkId] = { total: 0, pendentes: 0, pagas: 0 }
        }
        groupedExpenses[linkId].total++
        if (exp.status === 'Paga') {
          groupedExpenses[linkId].pagas++
        } else {
          groupedExpenses[linkId].pendentes++
        }
      }
      setExpensesByInvoice(groupedExpenses)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar dados de notas, produtos ou vínculos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Classificações e regras dos Itens A e B
  const isServiceNota = (inv: InboundInvoiceModel) => {
    const st = String(inv.status || '')
    return (
      inv.tipo_documento === 'nfse' ||
      st === 'Processada sem Estoque' ||
      st === 'Dispensada de Manifestação SEFAZ' ||
      inv.dispensa_estoque_servico === true
    )
  }

  const isNfeMaterial = (inv: InboundInvoiceModel) => {
    return inv.tipo_documento !== 'nfse' && !inv.dispensa_estoque_servico
  }

  const isEntradaJaRealizada = (inv: InboundInvoiceModel) => {
    const statusLower = String(inv.status || '').toLowerCase()
    const statusAutoLower = String(inv.status_automacao || '').toLowerCase()
    const statusConfLower = String(inv.status_conferencia || '').toLowerCase()
    const emitNome = (inv.emitente_nome || '').toUpperCase()
    const obs = (inv.observacoes || '').toLowerCase()

    const isAtlanta = emitNome.includes('ATLANTA')

    return (
      statusLower === 'processada com estoque' ||
      statusLower === 'processada sem estoque' ||
      statusLower === 'processado' ||
      statusLower === 'concluída' ||
      statusLower === 'concluida' ||
      statusConfLower === 'concluida' ||
      statusConfLower === 'concluída' ||
      statusConfLower === 'conferida' ||
      statusAutoLower === 'entrada completa gerada' ||
      statusAutoLower === 'entrada no estoque gerada' ||
      statusAutoLower === 'entrada financeira gerada' ||
      obs.includes('nenhum item movimentou estoque físico') ||
      obs.includes('nota de compra com entrada de estoque') ||
      isAtlanta
    )
  }

  // "Alocar a Projeto" aparece para TODAS as notas já lançadas/conferidas — com estoque,
  // sem estoque ("Processada sem Estoque"), material ou despesa/serviço direto. Fica
  // escondido apenas para notas ainda em processamento (sem entrada/conferência) e para
  // Canceladas/Rejeitadas/Não Localizadas (cancelamento anula as alocações via hook
  // inbound_project_cost_cascade — não deve reabrir alocação).
  const canAlocarProjeto = (inv: InboundInvoiceModel) => {
    const st = String(inv.status || '')
    if (st === 'Cancelada' || st === 'Rejeitada' || st === 'Nao Localizada') return false
    return isEntradaJaRealizada(inv)
  }

  const canDarEntradaEstoque = (inv: InboundInvoiceModel) => {
    if (!isNfeMaterial(inv)) return false
    if (isEntradaJaRealizada(inv)) return false

    const manifestTipo = (inv.manifestacao_tipo || '').toLowerCase()
    const manifestStatus = (inv.manifestacao_status || '').toLowerCase()
    const statusAuto = (inv.status_automacao || '').toLowerCase()

    const isManifestada =
      Boolean(inv.manifestacao_tipo) ||
      manifestTipo.includes('ciencia') ||
      manifestTipo.includes('ciência') ||
      manifestTipo.includes('confirm') ||
      manifestStatus.includes('ciencia') ||
      manifestStatus.includes('ciência') ||
      manifestStatus.includes('confirm') ||
      statusAuto.includes('manifestada')

    const hasItens = Array.isArray(inv.itens_json) && inv.itens_json.length > 0

    return isManifestada || hasItens
  }

  const openInvoiceInConferenciaModal = (
    inv: InboundInvoiceModel,
    itemsToLoad: any[],
    rawXml = '',
  ) => {
    const totalNota = Number(inv.valor_total) || 0
    const vProd = Number(inv.valor_produtos) || totalNota

    const mappedItems: ParsedItemWithForm[] = itemsToLoad.map((it: any, idx: number) => {
      const q = Number(it.quantidade) || 1
      const pUnit = Number(it.preco_unitario) || 0
      const sub = Number(it.subtotal) || Number((q * pUnit).toFixed(2))

      const uCom = (it.unidade || 'UN').trim()
      const uComLower = uCom.toLowerCase()
      let suggestedDestUnit = 'un'
      if (uComLower.includes('rolo') || uComLower.includes('bobina') || uComLower.includes('rl')) {
        suggestedDestUnit = 'm'
      }

      const match = findMatchingLink(
        {
          supplierCnpj: inv.emitente_cnpj,
          supplierProductCode: it.codigo,
          supplierDescription: it.descricao,
          ncm: it.ncm,
        },
        cachedLinks,
      )

      let autoProdId = match?.productId || it.produto_id
      let autoProdCodigo = match?.productCode || it.produto_codigo
      let autoProdNome = match?.productName || it.produto_nome
      let isAutoLinked = Boolean(match || it.produto_id)

      if (!autoProdId) {
        const exactProd = catalogProducts.find(
          (p) =>
            (p.codigo &&
              p.codigo.trim().toLowerCase() === (it.codigo || '').trim().toLowerCase()) ||
            (p.nome && normalizeItemText(p.nome) === normalizeItemText(it.descricao || '')),
        )
        if (exactProd) {
          autoProdId = exactProd.id
          autoProdCodigo = exactProd.codigo
          autoProdNome = exactProd.nome
          isAutoLinked = true
        }
      }

      return {
        codigo: it.codigo || `ITEM-${idx + 1}`,
        descricao: it.descricao || 'Item da NF-e',
        nome_personalizado: it.nome_personalizado || match?.customName || '',
        produto_id: autoProdId || undefined,
        produto_codigo: autoProdCodigo || undefined,
        produto_nome: autoProdNome || undefined,
        vinculo_automatico: isAutoLinked,
        link_id: match?.linkId || it.link_id,
        ncm: it.ncm || '',
        cfop: it.cfop || '',
        unidade: uCom,
        quantidade: q,
        preco_unitario: pUnit,
        subtotal: sub,
        movimentar_estoque: it.movimentar_estoque !== false,
        desmembramento: it.desmembramento || {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: suggestedDestUnit,
          quantidade_final: q,
        },
      }
    })

    const effectiveXml = rawXml || inv.xml_raw || ''
    setXmlContent(effectiveXml)

    // Tentar extrair condições e duplicatas do XML da nota (ou parcelas salvas no inv)
    let extractedInstallments: Array<{
      numero: string | number
      vencimento: string
      valor: number
    }> = []
    let extractedPaymentMethod: 'Boleto' | 'Pix' | 'Transferencia' | 'Cartao' | 'Dinheiro' =
      'Boleto'
    let extractedPaymentMode: 'a_vista' | 'parcelado' = 'a_vista'
    let suggestedForma = 'Boleto'

    if (effectiveXml) {
      try {
        const parsedXml = parseNfeXmlContent(effectiveXml)
        if (parsedXml.installments && parsedXml.installments.length > 0) {
          extractedInstallments = parsedXml.installments
        }
        suggestedForma = parsedXml.forma_pagamento_sugerida || 'Boleto'
        extractedPaymentMode =
          parsedXml.condicao_pagamento_tipo ||
          (extractedInstallments.length > 1 ? 'parcelado' : 'a_vista')
      } catch (parseErr) {
        console.warn('Aviso: falha ao extrair duplicatas do XML em conferência:', parseErr)
      }
    }

    // Se o XML não tinha ou deu erro, verificar se a nota já tinha parcelas salvas em pagamento_parcelas_json
    if (
      extractedInstallments.length === 0 &&
      Array.isArray(inv.pagamento_parcelas_json) &&
      inv.pagamento_parcelas_json.length > 0
    ) {
      extractedInstallments = inv.pagamento_parcelas_json.map((p: any, pIdx: number) => ({
        numero: p.numero || pIdx + 1,
        vencimento: p.vencimento,
        valor: Number(p.valor) || 0,
      }))
      extractedPaymentMode = extractedInstallments.length > 1 ? 'parcelado' : 'a_vista'
    }

    // Fallback de parcelas se ainda vazio
    if (extractedInstallments.length === 0) {
      const fallbackVenc =
        (inv.data_emissao || '').split('T')[0] ||
        new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
      extractedInstallments = [
        {
          numero: 1,
          vencimento: fallbackVenc,
          valor: totalNota,
        },
      ]
    }

    // Mapear meio de pagamento para as opções aceitas pelo select
    if (suggestedForma === 'PIX' || suggestedForma === 'Pix') {
      extractedPaymentMethod = 'Pix'
    } else if (suggestedForma === 'Dinheiro') {
      extractedPaymentMethod = 'Dinheiro'
    } else if (suggestedForma.includes('Cartão') || suggestedForma.includes('Cartao')) {
      extractedPaymentMethod = 'Cartao'
    } else {
      extractedPaymentMethod = 'Boleto'
    }

    const firstVenc =
      extractedInstallments[0]?.vencimento ||
      (inv.data_emissao || '').split('T')[0] ||
      new Date().toISOString().split('T')[0]
    setFirstDueDate(firstVenc)
    setNumInstallments(Math.max(1, extractedInstallments.length))
    setPaymentMode(extractedPaymentMode)
    setPaymentMethodName(extractedPaymentMethod)
    setXmlInstallments(extractedInstallments)
    setCustomPayableAmount(totalNota)
    setIsManualAmountEdited(false)
    setIsManualCommercialEdited(false)
    setDontTrackStock(false)

    setParsedData({
      id: inv.id,
      chave_acesso: inv.chave_acesso,
      numero_nota: inv.numero_nota || '0000',
      serie: inv.serie || '1',
      emitente_nome: inv.emitente_nome || 'Fornecedor',
      emitente_cnpj: inv.emitente_cnpj || '',
      destinatario_cnpj: inv.destinatario_cnpj || '',
      data_emissao:
        (inv.data_emissao || '').split('T')[0] || new Date().toISOString().split('T')[0],
      data_entrada: new Date().toISOString().split('T')[0],
      valor_total: totalNota,
      valor_produtos: vProd,
      origem: 'Upload XML Manual',
      itens: mappedItems,
      installments: extractedInstallments,
      forma_pagamento_sugerida: suggestedForma,
      condicao_pagamento_tipo: extractedPaymentMode,
    })

    // Marca como RECONFERÊNCIA (nota já cadastrada): o banner do dialog avisa o usuário
    // e a alocação de projeto segue idempotente (não duplica se já houver alocação ativa).
    setExistingInvoiceId(inv.id || '')
    setUploadDialogOpen(true)
  }

  const handleDarEntradaEstoque = async (inv: InboundInvoiceModel) => {
    let items = inv.itens_json || []
    let xmlContentFound = inv.xml_raw || ''

    // Se a nota não tem itens ou ainda não tem XML gravado, buscar sob demanda.
    // Nota de serviço (NFS-e/despacho sem itens) reaberta para "Alocar a Projeto":
    // sem itens na SEFAZ, entra no dialog apenas com o item representativo —
    // alocação "nota inteira" e financeiro continuam funcionando.
    if (items.length === 0 && isServiceNota(inv)) {
      items = [
        {
          codigo: 'SERVICO',
          descricao: inv.numero_nota
            ? `Serviço — NF ${inv.numero_nota}`
            : 'Serviço prestado (nota de serviço)',
          unidade: 'un',
          quantidade: 1,
          preco_unitario: Number(inv.valor_total) || 0,
          subtotal: Number(inv.valor_total) || 0,
          movimentar_estoque: false,
        },
      ]
      openInvoiceInConferenciaModal(inv, items, xmlContentFound)
      return
    }

    if (items.length === 0 || !xmlContentFound) {
      setFetchingItemsId(inv.id)
      try {
        if (items.length === 0) {
          const res = await fetchAndPopulateInboundInvoiceItems(inv)
          if (!res.ok || !res.itens || res.itens.length === 0) {
            toast({
              title: 'Itens da nota indisponíveis',
              description:
                'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
              variant: 'destructive',
            })
            return
          }
          items = res.itens
          // Se o fetch populou também o xml_raw na nota, atualizar a referência
          if (!xmlContentFound && (res as any).xml) {
            xmlContentFound = (res as any).xml
          }
        }

        // Se ainda não temos xmlContentFound e a nota possui chave de acesso, buscar diretamente da Focus
        if (!xmlContentFound && inv.chave_acesso) {
          try {
            const xmlRes = await downloadNfeXml(inv.chave_acesso)
            if (xmlRes.ok && xmlRes.xml) {
              xmlContentFound = xmlRes.xml
              // Persistir no banco para evitar nova busca
              pb.collection('inbound_invoices')
                .update(inv.id, {
                  xml_raw: xmlContentFound.slice(0, 500000),
                })
                .catch(() => {})
            }
          } catch (xmlFetchErr) {
            console.warn('Aviso ao buscar XML sob demanda para conferência:', xmlFetchErr)
          }
        }

        setInvoices((prev) =>
          prev.map((i) =>
            i.id === inv.id
              ? { ...i, itens_json: items, xml_raw: xmlContentFound || i.xml_raw }
              : i,
          ),
        )
      } catch (err: any) {
        toast({
          title: 'Itens da nota indisponíveis',
          description:
            'Itens da nota ainda não disponíveis na SEFAZ — tente novamente em alguns minutos',
          variant: 'destructive',
        })
        return
      } finally {
        setFetchingItemsId(null)
      }
    }

    openInvoiceInConferenciaModal(inv, items, xmlContentFound)
  }

  // Interceptar state de navegação vindo da página fiscal (/notas-fiscais-recebidas)
  useEffect(() => {
    const st = location.state as { openEntradaNotaId?: string } | null
    if (st?.openEntradaNotaId && invoices.length > 0) {
      const target = invoices.find((i) => i.id === st.openEntradaNotaId)
      if (target) {
        handleDarEntradaEstoque(target)
      }
    }
  }, [location.state, invoices.length])

  const handleOpenPayDialog = (inv: InboundInvoiceModel) => {
    setPayTarget({
      id: inv.id,
      numero: inv.numero_nota || 'S/N',
      fornecedorOuCliente: inv.emitente_nome || 'Prestador de Serviço',
      valor: Number(inv.valor_total) || 0,
      tipoOrigem: 'inbound',
      carteiraAtual: inv.carteira_pagamento,
      observacoesAtuais: inv.pagamento_observacoes,
    })
    setPayDialogOpen(true)
  }

  const handleOpenScheduleDialog = (inv: InboundInvoiceModel) => {
    setScheduleTarget({
      id: inv.id,
      numero: inv.numero_nota || 'S/N',
      fornecedorOuCliente: inv.emitente_nome || 'Prestador de Serviço',
      valor: Number(inv.valor_total) || 0,
      tipoOrigem: 'inbound',
      parcelasIniciais: inv.pagamento_parcelas_json,
    })
    setScheduleDialogOpen(true)
  }

  const renderPurchasePaymentBadge = (inv: InboundInvoiceModel) => {
    const expData = expensesByInvoice[inv.id]
    if (!expData || expData.total === 0) {
      return (
        <Badge
          variant="outline"
          className="border-dashed border-slate-300 text-slate-500 bg-slate-50/70 text-[10px] whitespace-nowrap"
        >
          Sem financeiro
        </Badge>
      )
    }

    if (expData.pendentes === 0 && expData.pagas > 0) {
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
          <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
          Financeiro Pago
        </Badge>
      )
    }

    return (
      <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
        <CreditCard className="h-3 w-3 text-amber-700 shrink-0" />
        {expData.pendentes} parcela(s) pendente(s)
      </Badge>
    )
  }

  const renderPaymentBadge = (inv: InboundInvoiceModel) => {
    const status = inv.pagamento_status || 'pendente'
    if (status === 'pago') {
      const dataPaga = inv.pagamento_pago_em || (inv as any).pagamento_data
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
          <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
          Pago {dataPaga ? `(${formatDate(dataPaga)})` : ''}
        </Badge>
      )
    }
    if (status === 'programado') {
      const primeiraData = inv.pagamento_parcelas_json?.[0]?.vencimento
      return (
        <Badge className="bg-blue-100 text-blue-800 border-blue-300 text-[10px] gap-1 font-semibold whitespace-nowrap">
          <Calendar className="h-3 w-3 text-blue-600 shrink-0" />
          Programado {primeiraData ? `(${formatDate(primeiraData)})` : ''}
        </Badge>
      )
    }
    return (
      <Badge
        variant="outline"
        className="text-slate-600 border-slate-300 bg-slate-50 text-[10px] whitespace-nowrap"
      >
        Pendente
      </Badge>
    )
  }

  // Parser client-side de XML de NF-e
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return

    const reader = new FileReader()
    reader.onload = (event) => {
      const xmlStr = event.target?.result as string
      setXmlContent(xmlStr)

      try {
        const parser = new DOMParser()
        const xmlDoc = parser.parseFromString(xmlStr, 'text/xml')

        const parseError = xmlDoc.getElementsByTagName('parsererror')
        if (parseError.length > 0) {
          toast({
            title: 'XML inválido',
            description: 'O arquivo enviado não é um XML válido.',
            variant: 'destructive',
          })
          return
        }

        const chNFe =
          xmlDoc.getElementsByTagName('chNFe')[0]?.textContent ||
          xmlDoc.getElementsByTagName('infNFe')[0]?.getAttribute('Id')?.replace('NFe', '') ||
          `CHAVE-${Date.now()}`

        const nNF = xmlDoc.getElementsByTagName('nNF')[0]?.textContent || '0000'
        const serie = xmlDoc.getElementsByTagName('serie')[0]?.textContent || '1'
        const dhEmi =
          xmlDoc.getElementsByTagName('dhEmi')[0]?.textContent ||
          xmlDoc.getElementsByTagName('dEmi')[0]?.textContent ||
          new Date().toISOString().split('T')[0]

        const emit = xmlDoc.getElementsByTagName('emit')[0]
        const emitNome = emit?.getElementsByTagName('xNome')[0]?.textContent || 'Fornecedor XML'
        const emitFantasia = emit?.getElementsByTagName('xFant')[0]?.textContent || ''
        const emitIE = emit?.getElementsByTagName('IE')[0]?.textContent?.trim() || ''
        const rawEmitCpfCnpj =
          emit?.getElementsByTagName('CNPJ')[0]?.textContent?.trim() ||
          emit?.getElementsByTagName('CPF')[0]?.textContent?.trim() ||
          ''
        const emitCNPJ = rawEmitCpfCnpj ? formatCPFCNPJ(rawEmitCpfCnpj) : '00.000.000/0000-00'

        // Extrair endereço do emitente se presente no XML (enderEmit)
        const enderEmit = emit?.getElementsByTagName('enderEmit')[0]
        const emitLogradouro = enderEmit?.getElementsByTagName('xLgr')[0]?.textContent || ''
        const emitNumero = enderEmit?.getElementsByTagName('nro')[0]?.textContent || ''
        const emitComplemento = enderEmit?.getElementsByTagName('xCpl')[0]?.textContent || ''
        const emitBairro = enderEmit?.getElementsByTagName('xBairro')[0]?.textContent || ''
        const emitCidade = enderEmit?.getElementsByTagName('xMun')[0]?.textContent || ''
        const emitUf = enderEmit?.getElementsByTagName('UF')[0]?.textContent || ''
        const rawEmitCep = enderEmit?.getElementsByTagName('CEP')[0]?.textContent || ''
        const emitCep = rawEmitCep ? formatCEP(rawEmitCep) : ''
        const emitTelefone = enderEmit?.getElementsByTagName('fone')[0]?.textContent || ''

        const dest = xmlDoc.getElementsByTagName('dest')[0]
        const destCNPJ =
          dest?.getElementsByTagName('CNPJ')[0]?.textContent ||
          dest?.getElementsByTagName('CPF')[0]?.textContent ||
          ''

        const vNF = parseFloat(xmlDoc.getElementsByTagName('vNF')[0]?.textContent || '0')
        const vProd = parseFloat(xmlDoc.getElementsByTagName('vProd')[0]?.textContent || '0')

        const detList = xmlDoc.getElementsByTagName('det')
        const parsedItems: ParsedItemWithForm[] = []

        for (let i = 0; i < detList.length; i++) {
          const det = detList[i]
          const prod = det.getElementsByTagName('prod')[0]
          if (prod) {
            const cProd = prod.getElementsByTagName('cProd')[0]?.textContent || ''
            const xProd = prod.getElementsByTagName('xProd')[0]?.textContent || ''
            const NCM = prod.getElementsByTagName('NCM')[0]?.textContent || ''
            const CFOP = prod.getElementsByTagName('CFOP')[0]?.textContent || ''
            const uCom = (prod.getElementsByTagName('uCom')[0]?.textContent || 'UN').trim()
            const qCom = parseFloat(prod.getElementsByTagName('qCom')[0]?.textContent || '1')
            const vUnCom = parseFloat(prod.getElementsByTagName('vUnCom')[0]?.textContent || '0')
            const vProdItem = parseFloat(prod.getElementsByTagName('vProd')[0]?.textContent || '0')

            // Sugerir unidade de desmembramento padrão (m para rolo/bobina, un para pct/cx)
            const uComLower = uCom.toLowerCase()
            let suggestedDestUnit = 'un'
            if (
              uComLower.includes('rolo') ||
              uComLower.includes('bobina') ||
              uComLower.includes('rl')
            ) {
              suggestedDestUnit = 'm'
            } else if (
              uComLower.includes('cx') ||
              uComLower.includes('pct') ||
              uComLower.includes('pacote')
            ) {
              suggestedDestUnit = 'un'
            }

            // Tentar casamento automático com links pré-existentes na collection nfe_item_links
            const match = findMatchingLink(
              {
                supplierCnpj: emitCNPJ,
                supplierProductCode: cProd,
                supplierDescription: xProd,
                ncm: NCM,
              },
              cachedLinks,
            )

            // Se não encontrou link específico, tentar casamento exato com catálogo por código ou nome
            let autoProdId = match?.productId
            let autoProdCodigo = match?.productCode
            let autoProdNome = match?.productName
            let isAutoLinked = Boolean(match)
            let matchedLinkId = match?.linkId

            let itemNaoMovimentarEstoque = false
            if (autoProdId) {
              const p = catalogProducts.find((cp) => cp.id === autoProdId)
              if (p?.nao_movimentar_estoque) {
                itemNaoMovimentarEstoque = true
              }
            } else {
              const exactProd = catalogProducts.find(
                (p) =>
                  (p.codigo && p.codigo.trim().toLowerCase() === cProd.trim().toLowerCase()) ||
                  (p.nome && normalizeItemText(p.nome) === normalizeItemText(xProd)),
              )
              if (exactProd) {
                autoProdId = exactProd.id
                autoProdCodigo = exactProd.codigo
                autoProdNome = exactProd.nome
                isAutoLinked = true
                if (exactProd.nao_movimentar_estoque) {
                  itemNaoMovimentarEstoque = true
                }
              }
            }

            parsedItems.push({
              codigo: cProd,
              descricao: xProd,
              nome_personalizado: match?.customName || '',
              produto_id: autoProdId || undefined,
              produto_codigo: autoProdCodigo || undefined,
              produto_nome: autoProdNome || undefined,
              vinculo_automatico: isAutoLinked,
              link_id: matchedLinkId || undefined,
              ncm: NCM,
              cfop: CFOP,
              unidade: uCom,
              quantidade: qCom,
              preco_unitario: vUnCom,
              subtotal: vProdItem,
              movimentar_estoque: !itemNaoMovimentarEstoque, // Pré-desmarcado se item estiver na memória como sem estoque
              desmembramento: {
                ativo: false,
                fator_conversao: 1,
                unidade_destino: suggestedDestUnit,
                quantidade_final: qCom,
              },
            })
          }
        }

        // Extração completa de condições financeiras usando parseNfeXmlContent
        let fullParsed: ReturnType<typeof parseNfeXmlContent> | null = null
        try {
          fullParsed = parseNfeXmlContent(xmlStr)
        } catch {
          fullParsed = null
        }

        const extractedInstallments = fullParsed?.installments || []
        const suggestedForma = fullParsed?.forma_pagamento_sugerida || 'Boleto'
        const extractedPaymentMode: 'a_vista' | 'parcelado' =
          fullParsed?.condicao_pagamento_tipo ||
          (extractedInstallments.length > 1 ? 'parcelado' : 'a_vista')

        let extractedPaymentMethod: 'Boleto' | 'Pix' | 'Transferencia' | 'Cartao' | 'Dinheiro' =
          'Boleto'
        if (suggestedForma === 'PIX' || suggestedForma === 'Pix') {
          extractedPaymentMethod = 'Pix'
        } else if (suggestedForma === 'Dinheiro') {
          extractedPaymentMethod = 'Dinheiro'
        } else if (suggestedForma.includes('Cartão') || suggestedForma.includes('Cartao')) {
          extractedPaymentMethod = 'Cartao'
        } else {
          extractedPaymentMethod = 'Boleto'
        }

        const emissaoDateStr = dhEmi.split('T')[0]
        const firstVenc =
          extractedInstallments[0]?.vencimento ||
          emissaoDateStr ||
          new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]

        setFirstDueDate(firstVenc)
        setNumInstallments(Math.max(1, extractedInstallments.length))
        setPaymentMode(extractedPaymentMode)
        setPaymentMethodName(extractedPaymentMethod)
        setXmlInstallments(extractedInstallments)

        const totalNota = vNF || vProd
        setCustomPayableAmount(totalNota)
        setIsManualAmountEdited(false)
        setIsManualCommercialEdited(false)
        setDontTrackStock(false)

        setParsedData({
          chave_acesso: chNFe,
          numero_nota: nNF,
          serie,
          emitente_nome: emitNome,
          emitente_cnpj: emitCNPJ,
          emitente_ie: emitIE,
          emitente_fantasia: emitFantasia,
          emitente_logradouro: emitLogradouro,
          emitente_numero: emitNumero,
          emitente_complemento: emitComplemento,
          emitente_bairro: emitBairro,
          emitente_cidade: emitCidade,
          emitente_uf: emitUf,
          emitente_cep: emitCep,
          emitente_telefone: emitTelefone,
          destinatario_cnpj: destCNPJ,
          data_emissao: emissaoDateStr,
          data_entrada: new Date().toISOString().split('T')[0],
          valor_total: totalNota,
          valor_produtos: vProd,
          origem: 'Upload XML Manual',
          itens: parsedItems,
          installments: extractedInstallments,
          forma_pagamento_sugerida: suggestedForma,
          condicao_pagamento_tipo: extractedPaymentMode,
        })

        toast({
          title: 'XML processado com sucesso!',
          description: `NF-e ${nNF} emitida por ${emitNome} (${parsedItems.length} itens).`,
        })
      } catch (err) {
        console.error('Erro ao processar XML:', err)
        toast({
          title: 'Erro de leitura',
          description: 'Não foi possível extrair dados da NF-e.',
          variant: 'destructive',
        })
      }
    }
    reader.readAsText(file)
  }

  // Alternar flag individual de estoque para um item
  const handleToggleItemStock = (itemIdx: number, checked: boolean) => {
    if (!parsedData) return
    const updated = [...parsedData.itens]
    updated[itemIdx] = {
      ...updated[itemIdx],
      movimentar_estoque: checked,
    }

    setParsedData({
      ...parsedData,
      itens: updated,
    })

    // Se todos ficarem desmarcados, atualizar visual do toggle global (apenas indicativo)
    const allUnchecked = updated.every((it) => !it.movimentar_estoque)
    if (allUnchecked) {
      setDontTrackStock(true)
    } else {
      setDontTrackStock(false)
    }
  }

  // Alternar toggle global: reflete em todos os itens da nota
  const handleToggleGlobalStock = (checked: boolean) => {
    setDontTrackStock(checked)
    if (!parsedData) return

    const updated = parsedData.itens.map((it) => ({
      ...it,
      movimentar_estoque: !checked,
    }))

    setParsedData({
      ...parsedData,
      itens: updated,
    })
  }

  // Abrir modal de desmembramento para um item
  const handleOpenDesmembramento = (itemIdx: number) => {
    if (!parsedData) return
    const it = parsedData.itens[itemIdx]
    setDesmembramentoItemIndex(itemIdx)
    setDesmembramentoForm({
      ativo: it.desmembramento?.ativo ?? false,
      fator_conversao: it.desmembramento?.fator_conversao || 1,
      unidade_destino: it.desmembramento?.unidade_destino || 'un',
    })
  }

  // Salvar configuração de desmembramento
  const handleSaveDesmembramento = () => {
    if (desmembramentoItemIndex === null || !parsedData) return
    const it = parsedData.itens[desmembramentoItemIndex]
    const fator = Math.max(1, Number(desmembramentoForm.fator_conversao) || 1)
    const isAtivo = desmembramentoForm.ativo
    const finalQty = isAtivo ? it.quantidade * fator : it.quantidade
    const unitDest = desmembramentoForm.unidade_destino || 'un'
    const novoCustoUnitario =
      isAtivo && finalQty > 0
        ? Number(((it.subtotal || it.quantidade * it.preco_unitario) / finalQty).toFixed(4))
        : it.preco_unitario

    const updated = [...parsedData.itens]
    updated[desmembramentoItemIndex] = {
      ...it,
      desmembramento: {
        ativo: isAtivo,
        fator_conversao: fator,
        unidade_destino: unitDest,
        quantidade_final: finalQty,
      },
    }

    setParsedData({
      ...parsedData,
      itens: updated,
    })

    setDesmembramentoItemIndex(null)
    toast({
      title: isAtivo ? 'Desmembramento configurado' : 'Desmembramento desativado',
      description: isAtivo
        ? `Item desmembrado em ${finalQty} ${unitDest} a ${formatCurrency(novoCustoUnitario)}/un.`
        : 'O item entrará com a quantidade original da nota.',
    })
  }

  // Confirmar Importação da Nota (com suporte a desmembramento e estoque individual)
  const handleConfirmImport = async () => {
    if (!parsedData) return

    // Alocação a projeto: validar ANTES de gravar qualquer coisa (regra do usuário:
    // item sem vínculo com produto do catálogo bloqueia o lançamento até a correção)
    const erroValidacao = validateProjectAllocation(allocConfig, parsedData.itens)
    if (erroValidacao) {
      toast({
        title: 'Alocação a projeto pendente de correção',
        description: erroValidacao,
        variant: 'destructive',
      })
      return
    }

    setImporting(true)
    try {
      // 0. ITEM 1: Cadastro automático e não duplicado do fornecedor
      try {
        await ensureSupplierFromNfe({
          nome: parsedData.emitente_nome,
          cnpjCpf: parsedData.emitente_cnpj,
          ie: parsedData.emitente_ie,
          fantasia: parsedData.emitente_fantasia,
          logradouro: parsedData.emitente_logradouro,
          numero: parsedData.emitente_numero,
          complemento: parsedData.emitente_complemento,
          bairro: parsedData.emitente_bairro,
          cidade: parsedData.emitente_cidade,
          uf: parsedData.emitente_uf,
          cep: parsedData.emitente_cep,
          telefone: parsedData.emitente_telefone,
        })
      } catch (suppErr) {
        console.warn('Aviso: Falha ao sincronizar fornecedor automaticamente:', suppErr)
      }

      const itensProntos = parsedData.itens.map((it) => {
        const fator = it.desmembramento?.ativo
          ? Math.max(1, Number(it.desmembramento.fator_conversao) || 1)
          : 1
        const finalQty = it.desmembramento?.ativo ? it.quantidade * fator : it.quantidade

        return {
          codigo: it.codigo,
          descricao: it.descricao,
          nome_personalizado: it.nome_personalizado || '',
          produto_id: it.produto_id || '',
          produto_codigo: it.produto_codigo || '',
          produto_nome: it.produto_nome || '',
          vinculo_automatico: Boolean(it.vinculo_automatico),
          link_id: it.link_id || '',
          ncm: it.ncm || '',
          cfop: it.cfop || '',
          unidade: it.unidade || 'UN',
          quantidade: it.quantidade,
          preco_unitario: it.preco_unitario,
          subtotal: it.subtotal,
          movimentar_estoque: Boolean(it.movimentar_estoque),
          desmembramento: it.desmembramento?.ativo
            ? {
                ativo: true,
                fator_conversao: fator,
                unidade_destino: it.desmembramento.unidade_destino || 'un',
                quantidade_final: finalQty,
              }
            : {
                ativo: false,
                fator_conversao: 1,
                unidade_destino: it.unidade || 'UN',
                quantidade_final: it.quantidade,
              },
        }
      })

      // 1. Movimentar estoque para TODOS os itens marcados
      // Se não houver produto no catálogo, criar automaticamente para garantir a movimentação
      let itensMovimentadosCount = 0
      let itensPuladosCount = 0

      for (let i = 0; i < itensProntos.length; i++) {
        const it = itensProntos[i]
        if (!it.movimentar_estoque) {
          itensPuladosCount++
          continue
        }

        const quantidadeParaEstoque = it.desmembramento?.ativo
          ? it.desmembramento.quantidade_final
          : it.quantidade

        // Custo unitário efetivo da unidade desmembrada = total da linha / unidades desmembradas
        const custoUnitarioEfetivo =
          it.desmembramento?.ativo && quantidadeParaEstoque > 0
            ? Number(
                (
                  (it.subtotal || it.quantidade * it.preco_unitario) / quantidadeParaEstoque
                ).toFixed(4),
              )
            : it.preco_unitario || 0

        const obsDesmembramento = it.desmembramento?.ativo
          ? ` [Desmembrado: ${it.quantidade} ${it.unidade} x ${it.desmembramento.fator_conversao} = ${quantidadeParaEstoque} ${it.desmembramento.unidade_destino} a ${formatCurrency(custoUnitarioEfetivo)}/un]`
          : ` [Custo unit: ${formatCurrency(custoUnitarioEfetivo)}]`

        try {
          let foundProd: ProductModel | null = null

          // Prioridade 1: ID direto do produto vinculado
          if (it.produto_id) {
            try {
              foundProd = await pb.collection('products').getOne<ProductModel>(it.produto_id)
            } catch {
              foundProd = null
            }
          }

          // Prioridade 2: Busca por código ou nome original ou nome personalizado
          if (!foundProd) {
            const queries = []
            if (it.codigo) queries.push(`codigo="${it.codigo}"`)
            if (it.nome_personalizado) queries.push(`nome="${it.nome_personalizado}"`)
            if (it.descricao) queries.push(`nome="${it.descricao}"`)

            if (queries.length > 0) {
              try {
                foundProd = await pb
                  .collection('products')
                  .getFirstListItem<ProductModel>(queries.join(' || '))
              } catch {
                foundProd = null
              }
            }
          }

          // Prioridade 3: Se ainda não encontrou, CRIA automaticamente o produto no catálogo
          if (!foundProd) {
            const nextCode = await getNextSequence('products', 'PRO')
            const prodNome = it.nome_personalizado?.trim() || it.descricao
            const unitMedida = it.desmembramento?.ativo
              ? (it.desmembramento.unidade_destino || 'UN').toUpperCase()
              : (it.unidade || 'UN').toUpperCase()

            const newProdPayload = {
              codigo: nextCode,
              nome: prodNome,
              tipo: 'Produto' as const,
              status: 'Ativo' as const,
              ncm: it.ncm || '',
              cfop: it.cfop || '5.102',
              unidade_medida: unitMedida,
              unidade_comercial: it.desmembramento?.ativo
                ? (it.desmembramento.unidade_destino || 'UN').toUpperCase()
                : it.unidade || 'UN',
              custo_unitario: custoUnitarioEfetivo,
              preco_venda: Number((custoUnitarioEfetivo * 1.5).toFixed(2)),
              markup: 1.5,
              estoque_minimo: 0,
              fornecedor_padrao: parsedData.emitente_nome,
              ultimo_preco_pago: custoUnitarioEfetivo,
              nao_faturavel: false,
            }

            foundProd = await pb.collection('products').create<ProductModel>(newProdPayload)

            // Vincular de volta ao item para constar no histórico
            it.produto_id = foundProd.id
            it.produto_codigo = foundProd.codigo
            it.produto_nome = foundProd.nome
            it.vinculo_automatico = true

            // Salvar vínculo persistente em nfe_item_links para memorizar fornecedor
            try {
              await saveNfeItemLink({
                supplierCnpj: parsedData.emitente_cnpj,
                supplierProductCode: it.codigo,
                supplierDescription: it.descricao,
                ncm: it.ncm,
                productId: foundProd.id,
                customName: prodNome,
              })
            } catch (linkErr) {
              console.warn('Falha ao gravar nfe_item_link automático:', linkErr)
            }
          } else {
            it.produto_id = foundProd.id
            it.produto_codigo = foundProd.codigo
            it.produto_nome = foundProd.nome
          }

          if (foundProd) {
            const nomeEfetivo = it.nome_personalizado || it.descricao
            await pb.collection('stock_movements').create({
              produto: foundProd.id,
              tipo: 'entrada',
              quantidade: quantidadeParaEstoque,
              motivo: 'compra',
              data: new Date().toISOString(),
              observacoes: `Entrada NF-e ${parsedData.numero_nota} (${parsedData.emitente_nome}) - Item: "${nomeEfetivo}"${obsDesmembramento}`,
            })

            // Atualizar custo_unitario e ultimo_preco_pago do produto com o custo unitário efetivo
            await pb.collection('products').update(foundProd.id, {
              custo_unitario: custoUnitarioEfetivo,
              ultimo_preco_pago: custoUnitarioEfetivo,
              fornecedor_padrao: parsedData.emitente_nome,
            })
            itensMovimentadosCount++
          }
        } catch (itemErr) {
          console.error(`Erro ao movimentar item ${it.descricao}:`, itemErr)
          itensPuladosCount++
        }
      }

      const anyStockMoved = itensMovimentadosCount > 0
      const statusValue = anyStockMoved ? 'Processada com Estoque' : 'Processada sem Estoque'

      // Tratar datas vazias/ausentes: PocketBase rejeita "" em campos date, converter para null
      const safeDataEmissao =
        parsedData.data_emissao && parsedData.data_emissao.trim()
          ? parsedData.data_emissao.trim()
          : null
      const safeDataEntrada =
        parsedData.data_entrada && parsedData.data_entrada.trim()
          ? parsedData.data_entrada.trim()
          : null

      // Observação exata e verídica
      let obsTexto = ''
      if (itensMovimentadosCount === 0) {
        obsTexto =
          'Nota de compra importada - Nenhum item movimentou estoque físico (despesa direta).'
      } else if (itensPuladosCount === 0) {
        obsTexto = `Nota de compra com entrada de estoque (${itensMovimentadosCount} de ${itensProntos.length} itens movimentados).`
      } else {
        obsTexto = `Nota de compra com entrada de estoque (${itensMovimentadosCount} movimentados, ${itensPuladosCount} desconsiderados de ${itensProntos.length} itens).`
      }

      const payload = {
        chave_acesso: parsedData.chave_acesso,
        numero_nota: parsedData.numero_nota,
        serie: parsedData.serie,
        emitente_nome: parsedData.emitente_nome,
        emitente_cnpj: parsedData.emitente_cnpj,
        destinatario_cnpj: parsedData.destinatario_cnpj,
        data_emissao: safeDataEmissao,
        data_entrada: safeDataEntrada,
        valor_total: parsedData.valor_total,
        valor_produtos: parsedData.valor_produtos,
        status: statusValue,
        origem: parsedData.origem || 'Upload XML Manual',
        xml_raw: xmlContent ? xmlContent.slice(0, 500000) : '',
        itens_json: itensProntos,
        nao_movimentar_estoque: !anyStockMoved,
        observacoes: obsTexto,
      }

      // Prevenir 400 validation_not_unique em chave_acesso duplicada
      let createdInvoice: InboundInvoiceModel
      let isUpdateMode = false

      const isNotaCompleted = true
      const payloadCompleto = {
        ...payload,
        status_conferencia: 'conferida',
        data_conferencia: new Date().toISOString(),
        status_automacao: 'Entrada completa gerada',
      }

      if (existingInvoiceId) {
        // Reconferência (botão "Alocar a Projeto" em nota já lançada): atualiza SEMPRE o
        // registro existente — inclusive notas de Digitação Manual (chave MANUAL-*), que
        // não podem cair no lookup por chave_acesso nem criar um registro duplicado.
        isUpdateMode = true
        createdInvoice = await pb
          .collection('inbound_invoices')
          .update<InboundInvoiceModel>(existingInvoiceId, payloadCompleto)
      } else if (parsedData.chave_acesso && !parsedData.chave_acesso.startsWith('MANUAL-')) {
        let existingInvoice: InboundInvoiceModel | null = null
        try {
          existingInvoice = await pb
            .collection('inbound_invoices')
            .getFirstListItem<InboundInvoiceModel>(`chave_acesso = "${parsedData.chave_acesso}"`)
        } catch {
          existingInvoice = null
        }

        if (existingInvoice) {
          isUpdateMode = true
          createdInvoice = await pb
            .collection('inbound_invoices')
            .update<InboundInvoiceModel>(existingInvoice.id, payloadCompleto)
        } else {
          createdInvoice = await pb
            .collection('inbound_invoices')
            .create<InboundInvoiceModel>(payloadCompleto)
        }
      } else {
        createdInvoice = await pb
          .collection('inbound_invoices')
          .create<InboundInvoiceModel>(payloadCompleto)
      }

      // 2. Gerar lançamentos no FINANCEIRO: CONTAS A PAGAR (centralizado via syncInboundPurchaseExpense)
      let parcelasGeradas = 0
      const valorAPagar = customPayableAmount > 0 ? customPayableAmount : parsedData.valor_total

      if (valorAPagar > 0) {
        // Determinar se usamos a lista explícita de duplicatas do XML ou geração por intervalo
        // Regra: se o usuário NÃO fez alteração manual (isManualCommercialEdited = false) e NÃO editou o valor (isManualAmountEdited = false)
        // e temos duplicatas do XML disponíveis, enviar a lista explícita com vencimentos e valores reais
        const hasXmlInstallments = Array.isArray(xmlInstallments) && xmlInstallments.length > 0
        const shouldUseXmlInstallmentsList =
          !isManualCommercialEdited && !isManualAmountEdited && hasXmlInstallments

        const parsedParcelasForService = shouldUseXmlInstallmentsList
          ? xmlInstallments.map((x, idx) => ({
              numero: Number(x.numero) || idx + 1,
              vencimento: x.vencimento,
              valor: Number(x.valor) || 0,
            }))
          : undefined

        const syncResult = await syncInboundPurchaseExpense({
          inboundId: createdInvoice.id,
          numeroNota: parsedData.numero_nota,
          fornecedorNome: parsedData.emitente_nome,
          fornecedorCnpj: parsedData.emitente_cnpj,
          valorTotal: valorAPagar,
          dataEmissao: safeDataEmissao || undefined,
          dataVencimento: firstDueDate || undefined,
          formaPagamento: paymentMethodName,
          numParcelas: paymentMode === 'parcelado' ? Math.max(1, numInstallments) : 1,
          parcelas: parsedParcelasForService,
          userName: (user as any)?.nome || (user as any)?.name || user?.email || 'Sistema',
          observacoes: `Contas a Pagar gerado pela entrada da NF-e ${parsedData.numero_nota}. Fornecedor: ${parsedData.emitente_nome}.`,
        })
        if (syncResult.success) {
          parcelasGeradas = syncResult.parcelasGeradas
        }
      }

      // 3. Alocação de custo a projeto/obra (nota inteira ou por item)
      // Funciona na criação E na reconferência de nota já existente (update mode):
      // idempotente — se a nota já tem alocação ativa, applyProjectAllocations não duplica.
      if (allocConfig.mode !== 'nenhum' && createdInvoice.id) {
        try {
          const criadas = await applyProjectAllocations({
            config: allocConfig,
            itens: parsedData.itens,
            notaFiscalId: createdInvoice.id,
            numeroNota: parsedData.numero_nota,
            userId: user?.id,
            valorTotalNota: customPayableAmount > 0 ? customPayableAmount : parsedData.valor_total,
            dataNota: safeDataEmissao || undefined,
          })
          if (criadas > 0) {
            toast({
              title: 'Custo alocado ao projeto',
              description:
                criadas === 1
                  ? '1 lançamento de custo de material criado no painel do projeto.'
                  : `${criadas} lançamentos de custo de material criados no painel do projeto.`,
            })
          }
        } catch (allocErr: any) {
          console.error('Erro ao aplicar alocação de projeto:', allocErr)
          toast({
            title: 'Nota gravada, mas alocação a projeto falhou',
            description:
              allocErr?.message ||
              'A nota foi registrada, porém o custo não foi alocado ao projeto. Refaça a alocação.',
            variant: 'destructive',
          })
        }
      }

      if (isUpdateMode) {
        toast({
          title: 'Nota atualizada!',
          description: `A NF-e ${parsedData.numero_nota} já estava cadastrada e seus dados foram atualizados. (Itens no estoque: ${itensMovimentadosCount}, Parcelas: ${parcelasGeradas})`,
        })
      } else {
        toast({
          title: 'Nota de compra registrada!',
          description: `Itens movimentados no estoque: ${itensMovimentadosCount}. Parcelas no financeiro: ${parcelasGeradas}.`,
        })
      }

      setUploadDialogOpen(false)
      setManualEntryDialogOpen(false)
      resetAllocConfig()
      setParsedData(null)
      setXmlContent('')
      setExistingInvoiceId('')
      loadData()
    } catch (err: any) {
      console.error('Erro detalhado ao gravar nota:', err)
      const dataErrors = err?.data?.data
      let detailedMsg = err?.message || 'Falha ao salvar a nota de compra.'
      if (dataErrors && typeof dataErrors === 'object') {
        const errorDetails = Object.entries(dataErrors)
          .map(
            ([field, fieldErr]: [string, any]) =>
              `${field}: ${fieldErr?.message || JSON.stringify(fieldErr)}`,
          )
          .join('; ')
        if (errorDetails) {
          detailedMsg = `${detailedMsg} (${errorDetails})`
        }
      }
      toast({
        title: 'Erro ao gravar nota',
        description: detailedMsg,
        variant: 'destructive',
      })
    } finally {
      setImporting(false)
    }
  }

  // ===================== ENTRADA MANUAL =====================
  const handleOpenManualEntry = () => {
    setManualNotaForm({
      numero_nota: '',
      serie: '1',
      emitente_nome: '',
      emitente_cnpj: '',
      data_emissao: new Date().toISOString().split('T')[0],
    })
    setManualItems([
      {
        codigo: 'PROD-1',
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        preco_unitario: 0,
        subtotal: 0,
        movimentar_estoque: true,
        desmembramento: {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: 'un',
          quantidade_final: 1,
        },
      },
    ])
    setManualEntryDialogOpen(true)
  }

  const handleAddManualItem = () => {
    setManualItems([
      ...manualItems,
      {
        codigo: `PROD-${manualItems.length + 1}`,
        descricao: '',
        unidade: 'un',
        quantidade: 1,
        preco_unitario: 0,
        subtotal: 0,
        movimentar_estoque: true,
        desmembramento: {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: 'un',
          quantidade_final: 1,
        },
      },
    ])
  }

  const handleRemoveManualItem = (idx: number) => {
    setManualItems(manualItems.filter((_, i) => i !== idx))
  }

  const handleUpdateManualItem = (idx: number, patch: Partial<ParsedItemWithForm>) => {
    const updated = [...manualItems]
    const cur = updated[idx]
    const merged = { ...cur, ...patch }
    // recalcular subtotal
    if ('quantidade' in patch || 'preco_unitario' in patch) {
      merged.subtotal = Number((merged.quantidade * merged.preco_unitario).toFixed(2))
    }
    // recalcular quantidade final do desmembramento
    if (merged.desmembramento?.ativo) {
      merged.desmembramento.quantidade_final =
        merged.quantidade * merged.desmembramento.fator_conversao
    }
    updated[idx] = merged
    setManualItems(updated)
  }

  const handleProceedManualToConfirmation = () => {
    if (!manualNotaForm.numero_nota || !manualNotaForm.emitente_nome) {
      toast({
        title: 'Campos obrigatórios',
        description: 'Informe o número da nota e o fornecedor.',
        variant: 'destructive',
      })
      return
    }

    if (manualItems.length === 0 || manualItems.some((i) => !i.descricao.trim())) {
      toast({
        title: 'Itens incompletos',
        description: 'Informe a descrição de todos os itens da nota.',
        variant: 'destructive',
      })
      return
    }

    const totalProd = manualItems.reduce((acc, it) => acc + (it.subtotal || 0), 0)

    // Tentar auto-vinculação também nos itens manuais
    const itemsWithMatching: ParsedItemWithForm[] = manualItems.map((it) => {
      const match = findMatchingLink(
        {
          supplierCnpj: manualNotaForm.emitente_cnpj,
          supplierProductCode: it.codigo,
          supplierDescription: it.descricao,
          ncm: it.ncm,
        },
        cachedLinks,
      )

      let autoProdId = match?.productId || it.produto_id
      let autoProdCodigo = match?.productCode || it.produto_codigo
      let autoProdNome = match?.productName || it.produto_nome
      let isAutoLinked = Boolean(match || it.produto_id)
      let matchedLinkId = match?.linkId || it.link_id

      if (!autoProdId) {
        const exactProd = catalogProducts.find(
          (p) =>
            (p.codigo && p.codigo.trim().toLowerCase() === it.codigo.trim().toLowerCase()) ||
            (p.nome && normalizeItemText(p.nome) === normalizeItemText(it.descricao)),
        )
        if (exactProd) {
          autoProdId = exactProd.id
          autoProdCodigo = exactProd.codigo
          autoProdNome = exactProd.nome
          isAutoLinked = true
        }
      }

      return {
        codigo: it.codigo,
        descricao: it.descricao,
        ncm: it.ncm,
        cfop: it.cfop,
        unidade: it.unidade,
        quantidade: it.quantidade,
        preco_unitario: it.preco_unitario,
        subtotal: it.subtotal,
        movimentar_estoque: it.movimentar_estoque ?? true,
        desmembramento: it.desmembramento || {
          ativo: false,
          fator_conversao: 1,
          unidade_destino: it.unidade || 'un',
          quantidade_final: it.quantidade,
        },
        nome_personalizado: it.nome_personalizado || match?.customName || '',
        produto_id: autoProdId || undefined,
        produto_codigo: autoProdCodigo || undefined,
        produto_nome: autoProdNome || undefined,
        vinculo_automatico: isAutoLinked,
        link_id: matchedLinkId || undefined,
      }
    })

    setParsedData({
      chave_acesso: `MANUAL-${Date.now()}`,
      numero_nota: manualNotaForm.numero_nota,
      serie: manualNotaForm.serie || '1',
      emitente_nome: manualNotaForm.emitente_nome,
      emitente_cnpj: manualNotaForm.emitente_cnpj || '00.000.000/0000-00',
      destinatario_cnpj: '',
      data_emissao: manualNotaForm.data_emissao,
      data_entrada: new Date().toISOString().split('T')[0],
      valor_total: totalProd,
      valor_produtos: totalProd,
      origem: 'Digitação Manual',
      itens: itemsWithMatching,
    })

    setCustomPayableAmount(totalProd)
    setIsManualAmountEdited(false)
    setManualEntryDialogOpen(false)
    setUploadDialogOpen(true) // Abre a mesma tela de conferência/financeiro
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <ArrowDownLeft className="h-5 w-5 text-blue-900" /> Notas de Compra &amp; Entrada de
            Estoque
          </h2>
          <p className="text-xs text-slate-500">
            Importação de XML de NF-e e digitação manual, com desmembramento de embalagens e
            controle individual de entrada no estoque.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={handleOpenManualEntry}
            className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" /> Entrada Manual
          </Button>
          <Button
            size="sm"
            onClick={() => setUploadDialogOpen(true)}
            className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
          >
            <FileUp className="mr-1.5 h-3.5 w-3.5" /> Dar Entrada por XML (NF-e)
          </Button>
        </div>
      </div>

      {/* Box informativo */}
      <div className="p-3.5 bg-blue-50/60 border border-blue-200 rounded-lg flex items-start gap-3">
        <ShieldAlert className="h-5 w-5 text-blue-900 shrink-0 mt-0.5" />
        <div className="text-xs space-y-1">
          <div className="font-bold text-blue-950">
            Entrada de Estoque &amp; Desmembramento Inteligente
          </div>
          <p className="text-slate-600 leading-relaxed text-[11px]">
            &bull; <strong>Desmembramento:</strong> ao receber embalagens como bobinas, rolos de
            cabo (ex: 100 m) ou pacotes fechados (ex: 50 un), informe o fator de conversão para o
            estoque armazenar as unidades unitárias desmembradas.
            <br />
            &bull; <strong>Não Contabilizar no Estoque:</strong> cada item da nota possui checkbox
            próprio para que materiais de uso imediato ou despesas diretas não movimentem o saldo
            físico.
          </p>
        </div>
      </div>

      {/* Tabela de Notas de Entrada */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número / Série</th>
                  <th className="px-4 py-3">Fornecedor / Emitente</th>
                  <th className="px-4 py-3">CNPJ Emitente</th>
                  <th className="px-4 py-3">Emissão / Entrada</th>
                  <th className="px-4 py-3 text-right">Valor Total</th>
                  <th className="px-4 py-3 text-center">Itens Desmembrados</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {invoices.map((inv) => {
                  const itensList = inv.itens_json || []
                  const hasDesmembrados = itensList.some(
                    (it: any) => it.desmembramento && it.desmembramento.ativo,
                  )
                  const hasIgnoredStock = itensList.some(
                    (it: any) => it.movimentar_estoque === false,
                  )

                  return (
                    <tr key={inv.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-blue-900">
                        NF-e {inv.numero_nota} (S: {inv.serie || '1'})
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">{inv.emitente_nome}</td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {formatCPFCNPJ(inv.emitente_cnpj)}
                      </td>
                      <td className="px-4 py-3 text-slate-600 font-mono">
                        {formatDate(inv.data_emissao || inv.created)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(inv.valor_total)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          {hasDesmembrados ? (
                            <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1">
                              <Split className="h-3 w-3" /> Desmembrada
                            </Badge>
                          ) : (
                            <span className="text-slate-400 text-[11px]">-</span>
                          )}
                          {hasIgnoredStock && (
                            <span className="text-[10px] text-amber-700 font-medium">
                              (Itens fora do estoque)
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex flex-col items-center gap-1">
                          <Badge
                            variant="outline"
                            className={
                              inv.status?.includes('sem Estoque')
                                ? 'text-amber-800 border-amber-300 bg-amber-50'
                                : 'text-blue-900 border-blue-200 bg-blue-50'
                            }
                          >
                            {inv.status || 'Importada'}
                          </Badge>
                          {isServiceNota(inv)
                            ? renderPaymentBadge(inv)
                            : renderPurchasePaymentBadge(inv)}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1 flex-wrap">
                          {/* Botão Dar Entrada no Estoque (NF-e de materiais) */}
                          {canDarEntradaEstoque(inv) && (
                            <Button
                              type="button"
                              size="sm"
                              disabled={fetchingItemsId === inv.id}
                              onClick={() => handleDarEntradaEstoque(inv)}
                              className="h-7 text-xs gap-1.5 bg-blue-900 hover:bg-blue-950 text-white font-semibold shadow-xs"
                              title="Dar entrada no estoque e conferir desmembramento"
                            >
                              {fetchingItemsId === inv.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <PackagePlus className="h-3.5 w-3.5 text-blue-200" />
                              )}
                              <span>Dar Entrada no Estoque</span>
                              {(!inv.itens_json || inv.itens_json.length === 0) && (
                                <span className="text-[9px] bg-blue-800 text-blue-200 px-1 py-0.2 rounded font-normal border border-blue-700/60">
                                  baixar itens
                                </span>
                              )}
                            </Button>
                          )}

                          {/* Indicador quando a entrada já foi realizada: botão inativo/oculto com status claro */}
                          {isEntradaJaRealizada(inv) && (
                            <Badge className="bg-emerald-100 text-emerald-900 border-emerald-300 text-[11px] gap-1 font-semibold py-1 px-2">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                              <span>Entrada realizada</span>
                              {inv.data_conferencia || inv.data_entrada ? (
                                <span className="font-normal text-[10px] text-emerald-800">
                                  ({formatDate(inv.data_conferencia || inv.data_entrada)})
                                </span>
                              ) : null}
                            </Badge>
                          )}

                          {/* Nota já lançada (entrada realizada ou despesa sem estoque): reabre
                              o MESMO dialog de conferência em modo update para alocar o custo a
                              projeto/obra — independente de classificação material/despesa */}
                          {canAlocarProjeto(inv) && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={fetchingItemsId === inv.id}
                              onClick={() => handleDarEntradaEstoque(inv)}
                              className="h-7 text-xs gap-1.5 border-violet-300 text-violet-800 hover:bg-violet-50 font-semibold"
                              title="Reabrir a conferência desta nota para alocar o custo a um projeto/obra"
                            >
                              {fetchingItemsId === inv.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <FolderOpen className="h-3.5 w-3.5 text-violet-700" />
                              )}
                              <span>Alocar a Projeto</span>
                            </Button>
                          )}

                          {/* Botões de Pagamento (NFS-e / notas de serviço) */}
                          {isServiceNota(inv) && hasPermission('financeiro', 'editar') && (
                            <>
                              <BotaoAcao
                                estado={
                                  inv.pagamento_status === 'pago' ? 'executada' : 'disponivel'
                                }
                                labelDisponivel="Marcar como Paga"
                                labelExecutada="Paga"
                                labelReversao="Estornar Pagamento"
                                permitirReversao={true}
                                variantDisponivel="outline"
                                size="sm"
                                className="h-7 text-xs font-semibold"
                                iconDisponivel={
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                                }
                                onClick={() => handleOpenPayDialog(inv)}
                                onRevert={async () => {
                                  try {
                                    await revertInboundServicePayment(inv.id, user?.name)
                                    toast({
                                      title: 'Pagamento Estornado',
                                      description:
                                        'A nota retornou para o status Pendente com sucesso.',
                                    })
                                    await loadData()
                                  } catch (revErr: any) {
                                    toast({
                                      title: 'Erro ao estornar',
                                      description:
                                        revErr?.message || 'Falha ao estornar pagamento.',
                                      variant: 'destructive',
                                    })
                                  }
                                }}
                                title="Marcar nota de serviço como paga"
                              />
                              {inv.pagamento_status !== 'pago' && (
                                <BotaoAcao
                                  estado={
                                    inv.pagamento_status === 'programado'
                                      ? 'executada'
                                      : 'disponivel'
                                  }
                                  labelDisponivel="Programar Pagamento"
                                  labelExecutada="Programada"
                                  size="sm"
                                  variantDisponivel="outline"
                                  className="h-7 text-xs font-semibold"
                                  iconDisponivel={<Calendar className="h-3 w-3 text-indigo-700" />}
                                  onClick={() => handleOpenScheduleDialog(inv)}
                                  title="Programar vencimentos da nota de serviço"
                                />
                              )}
                            </>
                          )}

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenInstallmentsDialog(inv)}
                            className="text-xs border-blue-200 text-blue-900 hover:bg-blue-50 font-medium h-7"
                          >
                            <Calendar className="mr-1 h-3.5 w-3.5 text-blue-700" /> Revisar
                            Vencimentos
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSelectedInvoice(inv)
                              setDetailsDialogOpen(true)
                            }}
                            className="text-xs text-slate-700 hover:text-slate-900 font-medium h-7"
                          >
                            <Eye className="mr-1 h-3.5 w-3.5" /> Ver Detalhes
                          </Button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {!loading && invoices.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhuma nota de compra cadastrada ainda.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ===================== MODAL ENTRADA POR XML / CONFERÊNCIA ===================== */}
      <Dialog
        open={uploadDialogOpen}
        onOpenChange={(open) => {
          setUploadDialogOpen(open)
          if (!open) setExistingInvoiceId('')
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileUp className="h-5 w-5 text-blue-900" /> Entrada de Nota de Compra (NF-e)
            </DialogTitle>
            {existingInvoiceId && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 -mt-1">
                Nota já cadastrada: esta é uma <strong>reconferência</strong>. A alocação a projeto
                só será gravada se a nota ainda não tiver alocação ativa.
              </p>
            )}
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {!parsedData && (
              <div className="border-2 border-dashed border-slate-300 hover:border-blue-900 rounded-lg p-6 text-center bg-slate-50/50 transition-colors">
                <Upload className="h-8 w-8 text-slate-400 mx-auto mb-2" />
                <div className="text-xs font-semibold text-slate-700 mb-1">
                  Selecione o arquivo XML da NF-e de Compra
                </div>
                <p className="text-[11px] text-slate-500 mb-3">
                  Os produtos, tributos e duplicatas serão extraídos automaticamente.
                </p>
                <Input
                  type="file"
                  accept=".xml"
                  onChange={handleFileUpload}
                  className="max-w-xs mx-auto text-xs"
                />
              </div>
            )}

            {parsedData && (
              <div className="space-y-4 bg-white p-4 border rounded-md shadow-xs">
                {/* Cabeçalho da Nota */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b pb-3">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      NF-e Nº {parsedData.numero_nota} — Série {parsedData.serie}
                    </h4>
                    <p className="text-xs text-slate-600">
                      Fornecedor:{' '}
                      <strong className="text-slate-800">{parsedData.emitente_nome}</strong> (CNPJ:{' '}
                      {formatCPFCNPJ(parsedData.emitente_cnpj)})
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Origem: {parsedData.origem || 'Upload XML'} &bull; Emissão:{' '}
                      {formatDate(parsedData.data_emissao)}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400 uppercase font-semibold">
                      Total da Nota
                    </div>
                    <div className="text-base font-black text-blue-950 font-mono">
                      {formatCurrency(parsedData.valor_total)}
                    </div>
                  </div>
                </div>

                {/* Toggle Global (Item 3 do pedido) */}
                <div className="p-3 bg-amber-50/80 border border-amber-200 rounded-lg flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Checkbox
                      id="globalDontTrack"
                      checked={dontTrackStock}
                      onCheckedChange={(checked) => handleToggleGlobalStock(Boolean(checked))}
                    />
                    <Label
                      htmlFor="globalDontTrack"
                      className="text-xs text-amber-950 cursor-pointer font-medium leading-relaxed"
                    >
                      Marcar <strong>TODOS</strong> os itens desta nota para NÃO contabilizar no
                      estoque (uso para despesas diretas/consumo).
                    </Label>
                  </div>
                  <span className="text-[10px] text-amber-800 shrink-0 font-medium">
                    (Ou ajuste individualmente item por item na tabela abaixo)
                  </span>
                </div>

                {/* Tabela de Itens com Desmembramento e Checkbox Individual */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PackageOpen className="h-4 w-4 text-blue-900" /> Itens da Nota de Compra (
                      {parsedData.itens.length}):
                    </Label>
                    <span className="text-[11px] text-slate-500">
                      Configure o desmembramento e a entrada física de cada item
                    </span>
                  </div>

                  <div className="max-h-72 overflow-y-auto border rounded-lg text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold sticky top-0 z-10 border-b">
                        <tr>
                          <th className="px-3 py-2 text-center w-20">Entrar Estoque?</th>
                          <th className="px-3 py-2">Item na Nota &amp; Catálogo Vinculado</th>
                          <th className="px-3 py-2 text-center">Ações / Vínculo</th>
                          <th className="px-3 py-2 text-center">Qtd. Nota</th>
                          <th className="px-3 py-2 text-center">Desmembramento</th>
                          <th className="px-3 py-2 text-center">Qtd. Final</th>
                          <th className="px-3 py-2 text-right">Subtotal</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {parsedData.itens.map((it, idx) => {
                          const isStockOn = it.movimentar_estoque
                          const isDesmembrado = it.desmembramento?.ativo
                          const finalQty = isDesmembrado
                            ? it.desmembramento.quantidade_final
                            : it.quantidade
                          const finalUnit = isDesmembrado
                            ? it.desmembramento.unidade_destino
                            : it.unidade

                          const isLinked = Boolean(it.produto_id)
                          const hasCustomName = Boolean(
                            it.nome_personalizado && it.nome_personalizado !== it.descricao,
                          )

                          return (
                            <tr
                              key={idx}
                              className={
                                isStockOn ? 'hover:bg-slate-50/70' : 'bg-slate-50/90 opacity-70'
                              }
                            >
                              {/* Toggle Individual de Estoque */}
                              <td className="px-3 py-2.5 text-center align-top">
                                <div className="flex flex-col items-center gap-1 mt-1">
                                  <Checkbox
                                    checked={isStockOn}
                                    onCheckedChange={(val) =>
                                      handleToggleItemStock(idx, Boolean(val))
                                    }
                                  />
                                  <span className="text-[10px] font-semibold text-slate-600">
                                    {isStockOn ? (
                                      <span className="text-emerald-700">Sim</span>
                                    ) : catalogProducts.find((p) => p.id === it.produto_id)
                                        ?.nao_movimentar_estoque ? (
                                      <Badge
                                        variant="outline"
                                        className="text-[9px] bg-amber-50 text-amber-800 border-amber-300 py-0 px-1 font-semibold whitespace-nowrap"
                                      >
                                        Sem entrada em estoque
                                      </Badge>
                                    ) : (
                                      <span className="text-rose-600">Não</span>
                                    )}
                                  </span>
                                </div>
                              </td>

                              {/* Descrição, Nome Personalizado e Catálogo Vinculado */}
                              <td className="px-3 py-2.5 align-top">
                                <div className="space-y-1.5">
                                  {/* Nome na Nota (XML) */}
                                  <div>
                                    <div className="text-[10px] font-semibold text-slate-400 uppercase tracking-wide">
                                      Descrição na Nota:
                                    </div>
                                    <div className="font-semibold text-slate-900 leading-snug">
                                      {it.descricao}
                                    </div>
                                    <div className="text-[11px] font-mono text-slate-500">
                                      Cód: {it.codigo} {it.ncm ? `• NCM: ${it.ncm}` : ''}
                                    </div>
                                  </div>

                                  {/* Nome Editado / Personalizado (se houver) */}
                                  {hasCustomName && (
                                    <div className="bg-amber-50/90 border border-amber-200/80 p-1.5 rounded text-[11px]">
                                      <span className="font-bold text-amber-900">
                                        Nome alterado p/ estoque:{' '}
                                      </span>
                                      <span className="font-medium text-amber-950">
                                        {it.nome_personalizado}
                                      </span>
                                    </div>
                                  )}

                                  {/* Produto do Catálogo Vinculado */}
                                  <div className="pt-0.5">
                                    {isLinked ? (
                                      <div className="flex flex-wrap items-center gap-1.5 bg-blue-50/90 border border-blue-200 p-1.5 rounded text-[11px]">
                                        <CheckCircle2 className="h-3.5 w-3.5 text-blue-700 shrink-0" />
                                        <span className="text-blue-900 font-bold">Catálogo:</span>
                                        <span className="font-semibold text-slate-800">
                                          {it.produto_nome ||
                                            catalogProducts.find((p) => p.id === it.produto_id)
                                              ?.nome}
                                        </span>
                                        {(it.produto_codigo ||
                                          catalogProducts.find((p) => p.id === it.produto_id)
                                            ?.codigo) && (
                                          <span className="font-mono text-[10px] text-blue-800 bg-blue-100/80 px-1 py-0.2 rounded">
                                            #
                                            {it.produto_codigo ||
                                              catalogProducts.find((p) => p.id === it.produto_id)
                                                ?.codigo}
                                          </span>
                                        )}
                                        {it.vinculo_automatico && (
                                          <Badge className="bg-indigo-100 text-indigo-800 border-indigo-200 text-[9px] py-0 px-1 font-semibold gap-0.5">
                                            <Sparkles className="h-2.5 w-2.5" /> Auto-vinculado
                                          </Badge>
                                        )}
                                      </div>
                                    ) : (
                                      <div className="flex items-center gap-1 text-[11px] text-amber-800 bg-amber-50/50 p-1 rounded border border-amber-200/50">
                                        <Unlink className="h-3 w-3 text-amber-600" />
                                        <span>Sem vínculo com o catálogo</span>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Ações de Vínculo e Edição de Nome */}
                              <td className="px-3 py-2.5 align-top text-center">
                                <div className="flex flex-col items-center gap-1.5">
                                  {/* Botão Vincular / Alterar Vínculo */}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenLinkDialog(idx)}
                                    className={`h-7 text-[11px] gap-1 w-full justify-center ${
                                      isLinked
                                        ? 'border-blue-300 text-blue-900 hover:bg-blue-50'
                                        : 'border-emerald-600 text-emerald-800 hover:bg-emerald-50 font-semibold'
                                    }`}
                                  >
                                    <Link2 className="h-3 w-3" />
                                    {isLinked ? 'Alterar Vínculo' : 'Vincular ao Catálogo'}
                                  </Button>

                                  {/* Botão Alterar Nome */}
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenEditName(idx)}
                                    className="h-7 text-[11px] gap-1 w-full justify-center border-slate-300 text-slate-700 hover:bg-slate-100"
                                  >
                                    <Edit2 className="h-3 w-3" />
                                    {hasCustomName ? 'Editar Nome' : 'Alterar Nome'}
                                  </Button>

                                  {/* Botão Desvincular se estiver vinculado */}
                                  {isLinked && (
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleUnlinkItem(idx)}
                                      className="h-5 text-[10px] text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-1 py-0"
                                    >
                                      <Unlink className="h-2.5 w-2.5 mr-1" /> Desvincular
                                    </Button>
                                  )}
                                </div>
                              </td>

                              {/* Qtd Original Nota */}
                              <td className="px-3 py-2.5 align-top text-center font-mono">
                                <span className="font-bold text-slate-800">{it.quantidade}</span>{' '}
                                <span className="text-slate-500">{it.unidade}</span>
                              </td>

                              {/* Ação de Desmembramento */}
                              <td className="px-3 py-2.5 align-top text-center">
                                {isDesmembrado ? (
                                  <div className="inline-flex flex-col items-center">
                                    <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1 font-semibold mb-1">
                                      <Split className="h-3 w-3" /> Fator:{' '}
                                      {it.desmembramento.fator_conversao}x
                                    </Badge>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => handleOpenDesmembramento(idx)}
                                      className="h-6 text-[10px] text-purple-700 underline p-0"
                                    >
                                      Editar fator
                                    </Button>
                                  </div>
                                ) : (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenDesmembramento(idx)}
                                    className="h-7 text-[11px] gap-1 text-slate-700 border-slate-300 hover:bg-purple-50 hover:text-purple-800"
                                  >
                                    <Split className="h-3 w-3" /> Desmembrar
                                  </Button>
                                )}
                              </td>

                              {/* Qtd Final no Estoque */}
                              <td className="px-3 py-2.5 align-top text-center">
                                {isStockOn ? (
                                  <div className="font-mono">
                                    <span className="font-bold text-blue-900 text-sm">
                                      +{finalQty}
                                    </span>{' '}
                                    <span className="text-slate-600 font-semibold">
                                      {finalUnit}
                                    </span>
                                    {isDesmembrado && (
                                      <div className="text-[10px] text-purple-700">
                                        ({it.quantidade} x {it.desmembramento.fator_conversao})
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[11px] font-semibold text-rose-600">
                                    Não entra em estoque
                                  </span>
                                )}
                              </td>

                              {/* Subtotal */}
                              <td className="px-3 py-2.5 align-top text-right font-mono">
                                <div className="font-bold text-slate-900">
                                  {formatCurrency(it.subtotal)}
                                </div>
                                {isDesmembrado && finalQty > 0 && (
                                  <div className="text-[10px] text-purple-700 font-normal">
                                    {formatCurrency((it.subtotal || 0) / finalQty)}/{finalUnit}
                                  </div>
                                )}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Condições de Pagamento / Contas a Pagar */}
                <div className="p-3.5 bg-blue-50/50 border border-blue-200 rounded-lg space-y-3">
                  {/* Card de resumo: Condições extraídas do XML da NF-e */}
                  {parsedData && (
                    <div className="p-3 bg-white rounded-lg border border-blue-200/90 shadow-xs space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                          <FileText className="h-4 w-4 text-blue-700 shrink-0" />
                          <span>Condições extraídas do XML da NF-e</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {isManualCommercialEdited || isManualAmountEdited ? (
                            <Badge
                              variant="outline"
                              className="bg-amber-50 text-amber-900 border-amber-300 text-[10px] font-semibold gap-1 py-0.5"
                            >
                              <AlertCircle className="h-3 w-3 text-amber-600 shrink-0" />
                              Ajuste manual aplicado
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px] font-semibold gap-1 py-0.5"
                            >
                              <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                              Preenchido via XML
                            </Badge>
                          )}
                          {(isManualCommercialEdited || isManualAmountEdited) && (
                            <button
                              type="button"
                              onClick={() => {
                                const origInstallments = parsedData.installments || []
                                const origSuggested =
                                  parsedData.forma_pagamento_sugerida || 'Boleto'
                                const origMode =
                                  parsedData.condicao_pagamento_tipo ||
                                  (origInstallments.length > 1 ? 'parcelado' : 'a_vista')

                                let origMethod:
                                  | 'Boleto'
                                  | 'Pix'
                                  | 'Transferencia'
                                  | 'Cartao'
                                  | 'Dinheiro' = 'Boleto'
                                if (origSuggested === 'PIX' || origSuggested === 'Pix') {
                                  origMethod = 'Pix'
                                } else if (origSuggested === 'Dinheiro') {
                                  origMethod = 'Dinheiro'
                                } else if (
                                  origSuggested.includes('Cartão') ||
                                  origSuggested.includes('Cartao')
                                ) {
                                  origMethod = 'Cartao'
                                } else {
                                  origMethod = 'Boleto'
                                }

                                const origVenc =
                                  origInstallments[0]?.vencimento ||
                                  parsedData.data_emissao ||
                                  new Date().toISOString().split('T')[0]

                                setPaymentMode(origMode)
                                setNumInstallments(Math.max(1, origInstallments.length))
                                setFirstDueDate(origVenc)
                                setPaymentMethodName(origMethod)
                                setXmlInstallments(origInstallments)
                                setCustomPayableAmount(parsedData.valor_total)
                                setIsManualAmountEdited(false)
                                setIsManualCommercialEdited(false)
                              }}
                              className="text-[10px] text-blue-700 hover:text-blue-900 underline font-medium cursor-pointer"
                            >
                              Restaurar originais do XML
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1 border-t border-slate-100">
                        <div>
                          <span className="text-slate-500 block">Meio (tPag):</span>
                          <span className="font-semibold text-slate-800">
                            {parsedData.forma_pagamento_sugerida || 'Não informado'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Condição (indPag):</span>
                          <span className="font-semibold text-slate-800">
                            {parsedData.condicao_pagamento_tipo === 'a_vista'
                              ? 'À Vista'
                              : 'A Prazo'}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Total da Fatura:</span>
                          <span className="font-mono font-bold text-slate-900">
                            {formatCurrency(parsedData.valor_total)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Duplicatas XML:</span>
                          <span className="font-semibold text-slate-800">
                            {parsedData.installments && parsedData.installments.length > 0
                              ? `${parsedData.installments.length} parcela(s)`
                              : 'Parcela única'}
                          </span>
                        </div>
                      </div>

                      {/* Lista resumida das duplicatas reais do XML */}
                      {parsedData.installments && parsedData.installments.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-100">
                          <div className="text-[10px] font-semibold text-slate-500 mb-1">
                            Vencimentos e valores extraídos:
                          </div>
                          <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                            {parsedData.installments.map((dup, dIdx) => (
                              <span
                                key={dIdx}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-50 border border-slate-200 text-[10px] font-mono text-slate-700"
                              >
                                <span className="font-semibold text-slate-900">#{dup.numero}:</span>
                                <span>{formatDate(dup.vencimento)}</span>
                                <span className="text-blue-900 font-bold">
                                  {formatCurrency(dup.valor)}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex items-center gap-2 text-xs font-bold text-blue-950 pt-1">
                    <CreditCard className="h-4 w-4 text-blue-800" />
                    Edição das Condições Comerciais &amp; Financeiro
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Forma de Pagamento
                      </Label>
                      <Select
                        value={paymentMode}
                        onValueChange={(val: 'a_vista' | 'parcelado') => {
                          setPaymentMode(val)
                          setIsManualCommercialEdited(true)
                          if (val === 'a_vista') {
                            setNumInstallments(1)
                          } else if (numInstallments <= 1) {
                            setNumInstallments(2)
                          }
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="a_vista">À Vista</SelectItem>
                          <SelectItem value="parcelado">Parcelado (30 em 30 dias)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {paymentMode === 'parcelado' && (
                      <div>
                        <Label className="text-[11px] font-semibold text-slate-700">
                          Número de Parcelas
                        </Label>
                        <Input
                          type="number"
                          min="2"
                          max="24"
                          value={numInstallments}
                          onChange={(e) => {
                            setNumInstallments(Math.max(2, parseInt(e.target.value, 10) || 2))
                            setIsManualCommercialEdited(true)
                          }}
                          className="h-8 text-xs bg-white"
                        />
                      </div>
                    )}

                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        1º Vencimento
                      </Label>
                      <Input
                        type="date"
                        value={firstDueDate}
                        onChange={(e) => {
                          setFirstDueDate(e.target.value)
                          setIsManualCommercialEdited(true)
                        }}
                        className="h-8 text-xs bg-white"
                      />
                    </div>

                    <div>
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Meio de Pagamento
                      </Label>
                      <Select
                        value={paymentMethodName}
                        onValueChange={(val: any) => {
                          setPaymentMethodName(val)
                          setIsManualCommercialEdited(true)
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="Boleto">Boleto Bancário</SelectItem>
                          <SelectItem value="Pix">PIX</SelectItem>
                          <SelectItem value="Transferencia">Transferência</SelectItem>
                          <SelectItem value="Cartao">Cartão de Crédito</SelectItem>
                          <SelectItem value="Dinheiro">Dinheiro</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="sm:col-span-2">
                      <div className="flex items-center justify-between">
                        <Label className="text-[11px] font-semibold text-slate-700">
                          Valor Total a Pagar no Financeiro (R$)
                        </Label>
                        {isManualAmountEdited && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsManualAmountEdited(false)
                              setCustomPayableAmount(parsedData.valor_total)
                            }}
                            className="text-[10px] text-blue-800 hover:underline cursor-pointer"
                          >
                            Restaurar valor total da nota
                          </button>
                        )}
                      </div>
                      <Input
                        type="number"
                        step="0.01"
                        value={customPayableAmount}
                        onChange={(e) => {
                          setIsManualAmountEdited(true)
                          setCustomPayableAmount(parseFloat(e.target.value) || 0)
                        }}
                        className="h-8 text-xs font-bold text-slate-900 bg-white"
                      />
                    </div>
                  </div>

                  <div className="text-[11px] text-slate-600 bg-white/80 p-2.5 rounded border border-blue-100 flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <span>
                      Serão criados no Financeiro:{' '}
                      <strong>
                        {paymentMode === 'parcelado' ? `${numInstallments} parcelas` : '1 parcela'}
                      </strong>{' '}
                      de{' '}
                      <strong>
                        {formatCurrency(
                          customPayableAmount / (paymentMode === 'parcelado' ? numInstallments : 1),
                        )}
                      </strong>{' '}
                      cada.
                    </span>
                    <span className="font-mono font-bold text-blue-900">
                      Total a pagar: {formatCurrency(customPayableAmount)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {parsedData && (
              <ProjectAllocationSection
                config={allocConfig}
                onChange={setAllocConfig}
                itens={parsedData.itens}
                valorTotalNota={
                  customPayableAmount > 0 ? customPayableAmount : parsedData.valor_total
                }
              />
            )}

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setUploadDialogOpen(false)
                  resetAllocConfig()
                  setParsedData(null)
                  setXmlContent('')
                  setExistingInvoiceId('')
                }}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                disabled={!parsedData || importing}
                onClick={handleConfirmImport}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold shadow-xs"
              >
                {importing ? 'Processando Entrada...' : 'Confirmar Entrada da Nota'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE DESMEMBRAMENTO DE ITEM ===================== */}
      <Dialog
        open={desmembramentoItemIndex !== null}
        onOpenChange={(open) => !open && setDesmembramentoItemIndex(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Split className="h-5 w-5 text-purple-800" /> Desmembramento de Embalagem / Item
            </DialogTitle>
          </DialogHeader>

          {desmembramentoItemIndex !== null && parsedData && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="p-3 bg-slate-50 border rounded-md">
                <div className="text-slate-500 font-semibold text-[11px]">Item Selecionado:</div>
                <div className="font-bold text-slate-900 text-sm">
                  {parsedData.itens[desmembramentoItemIndex].descricao}
                </div>
                <div className="text-slate-600 mt-1">
                  Quantidade original na nota:{' '}
                  <strong className="font-mono">
                    {parsedData.itens[desmembramentoItemIndex].quantidade}{' '}
                    {parsedData.itens[desmembramentoItemIndex].unidade}
                  </strong>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="desmembramentoAtivo"
                  checked={desmembramentoForm.ativo}
                  onCheckedChange={(checked) =>
                    setDesmembramentoForm({ ...desmembramentoForm, ativo: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor="desmembramentoAtivo"
                  className="font-semibold text-slate-800 cursor-pointer"
                >
                  Ativar desmembramento para este item
                </Label>
              </div>

              {desmembramentoForm.ativo && (
                <div className="space-y-3 p-3 bg-purple-50/60 border border-purple-200 rounded-md">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Qtd por Embalagem (Fator) *
                      </Label>
                      <Input
                        type="number"
                        min="1"
                        step="any"
                        value={desmembramentoForm.fator_conversao}
                        onChange={(e) =>
                          setDesmembramentoForm({
                            ...desmembramentoForm,
                            fator_conversao: parseFloat(e.target.value) || 1,
                          })
                        }
                        placeholder="Ex: 100 para rolo de 100m"
                        className="h-8 text-xs font-mono font-bold bg-white"
                      />
                      <span className="text-[10px] text-slate-500">
                        Ex: 1 rolo = 100 metros; 1 pct = 50 peças
                      </span>
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-700">
                        Unidade Resultante *
                      </Label>
                      <Select
                        value={desmembramentoForm.unidade_destino}
                        onValueChange={(val) =>
                          setDesmembramentoForm({ ...desmembramentoForm, unidade_destino: val })
                        }
                      >
                        <SelectTrigger className="h-8 text-xs bg-white">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {units.map((u) => {
                            const val = u.sigla || u.nome
                            return (
                              <SelectItem key={u.id} value={val}>
                                {u.nome} {u.sigla ? `(${u.sigla})` : ''}
                              </SelectItem>
                            )
                          })}
                        </SelectContent>
                      </Select>
                      <span className="text-[10px] text-slate-500">
                        Unidade que entrará no saldo do produto
                      </span>
                    </div>
                  </div>

                  {/* Resumo visual do cálculo */}
                  <div className="p-2.5 bg-white rounded border border-purple-200 text-xs text-purple-950 font-medium space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-purple-900">
                      <Info className="h-4 w-4" /> Resumo da Quantidade e Custo Unitário:
                    </div>
                    <div>
                      Quantidade final: {parsedData.itens[desmembramentoItemIndex].quantidade}{' '}
                      {parsedData.itens[desmembramentoItemIndex].unidade} &times;{' '}
                      {desmembramentoForm.fator_conversao} ={' '}
                      <span className="font-bold text-sm text-purple-900 font-mono">
                        {parsedData.itens[desmembramentoItemIndex].quantidade *
                          (Number(desmembramentoForm.fator_conversao) || 1)}{' '}
                        {desmembramentoForm.unidade_destino}
                      </span>{' '}
                      entrando no estoque físico.
                    </div>
                    {(() => {
                      const curItem = parsedData.itens[desmembramentoItemIndex]
                      const totalLinha =
                        curItem.subtotal || curItem.quantidade * curItem.preco_unitario
                      const finalQtyCalc =
                        curItem.quantidade * (Number(desmembramentoForm.fator_conversao) || 1)
                      const novoUnitario =
                        finalQtyCalc > 0 ? totalLinha / finalQtyCalc : curItem.preco_unitario
                      return (
                        <div className="pt-1 border-t border-purple-100 flex flex-col gap-0.5">
                          <div>
                            Valor total da linha:{' '}
                            <strong className="font-mono text-slate-800">
                              {formatCurrency(totalLinha)}
                            </strong>{' '}
                            (permanece o mesmo na nota e no financeiro)
                          </div>
                          <div>
                            Novo custo unitário:{' '}
                            <strong className="font-mono text-purple-900 text-sm">
                              {formatCurrency(novoUnitario)}
                            </strong>
                            <span className="text-slate-500 text-[11px]">
                              {' '}
                              / {desmembramentoForm.unidade_destino} ({formatCurrency(totalLinha)}{' '}
                              &divide; {finalQtyCalc})
                            </span>
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                </div>
              )}

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDesmembramentoItemIndex(null)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={handleSaveDesmembramento}
                  className="bg-purple-800 hover:bg-purple-900 text-white text-xs font-semibold"
                >
                  Aplicar Desmembramento
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL ENTRADA MANUAL ===================== */}
      <Dialog open={manualEntryDialogOpen} onOpenChange={setManualEntryDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Plus className="h-5 w-5 text-blue-900" /> Digitação Manual de Nota de Compra
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Número da NF-e *</Label>
                <Input
                  value={manualNotaForm.numero_nota}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, numero_nota: e.target.value })
                  }
                  placeholder="Ex: 12345"
                  className="h-8 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Série</Label>
                <Input
                  value={manualNotaForm.serie}
                  onChange={(e) => setManualNotaForm({ ...manualNotaForm, serie: e.target.value })}
                  placeholder="1"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Fornecedor / Emitente *
                </Label>
                <Input
                  value={manualNotaForm.emitente_nome}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, emitente_nome: e.target.value })
                  }
                  placeholder="Nome ou Razão Social do Fornecedor"
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CNPJ do Fornecedor</Label>
                <Input
                  value={manualNotaForm.emitente_cnpj}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, emitente_cnpj: e.target.value })
                  }
                  placeholder="00.000.000/0000-00"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Emissão</Label>
                <Input
                  type="date"
                  value={manualNotaForm.data_emissao}
                  onChange={(e) =>
                    setManualNotaForm({ ...manualNotaForm, data_emissao: e.target.value })
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Itens manuais */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-bold text-slate-900">Itens da Nota de Compra:</Label>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddManualItem}
                  className="h-7 text-xs text-blue-900 border-blue-200 hover:bg-blue-50"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" /> Adicionar Linha
                </Button>
              </div>

              <div className="border rounded-md overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b">
                    <tr>
                      <th className="px-3 py-2 w-28">Código</th>
                      <th className="px-3 py-2">Descrição do Produto</th>
                      <th className="px-3 py-2 w-24">Unidade</th>
                      <th className="px-3 py-2 w-20 text-center">Qtd</th>
                      <th className="px-3 py-2 w-24 text-right">Preço Unit.</th>
                      <th className="px-3 py-2 w-24 text-right">Subtotal</th>
                      <th className="px-3 py-2 w-10 text-center"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {manualItems.map((it, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2">
                          <Input
                            value={it.codigo}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, { codigo: e.target.value })
                            }
                            className="h-7 text-xs font-mono"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            value={it.descricao}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, { descricao: e.target.value })
                            }
                            placeholder="Descrição do item"
                            className="h-7 text-xs"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Select
                            value={it.unidade}
                            onValueChange={(val) => handleUpdateManualItem(idx, { unidade: val })}
                          >
                            <SelectTrigger className="h-7 text-xs">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {units.map((u) => {
                                const val = u.sigla || u.nome
                                return (
                                  <SelectItem key={u.id} value={val}>
                                    {val}
                                  </SelectItem>
                                )
                              })}
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="number"
                            min="1"
                            step="any"
                            value={it.quantidade}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, {
                                quantidade: parseFloat(e.target.value) || 0,
                              })
                            }
                            className="h-7 text-xs font-mono text-center"
                          />
                        </td>
                        <td className="px-3 py-2">
                          <Input
                            type="number"
                            step="0.01"
                            value={it.preco_unitario || ''}
                            onChange={(e) =>
                              handleUpdateManualItem(idx, {
                                preco_unitario: parseFloat(e.target.value) || 0,
                              })
                            }
                            placeholder="0,00"
                            className="h-7 text-xs font-mono text-right"
                          />
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-slate-800">
                          {formatCurrency(it.subtotal)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {manualItems.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => handleRemoveManualItem(idx)}
                              className="h-7 w-7 text-slate-400 hover:text-rose-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualEntryDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="button"
                onClick={handleProceedManualToConfirmation}
                className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold"
              >
                Avançar para Desmembramento &amp; Financeiro
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE VINCULAR ITEM AO CATÁLOGO ===================== */}
      <Dialog
        open={linkDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setLinkDialogOpen(false)
            setLinkItemIndex(null)
          }
        }}
      >
        <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Link2 className="h-5 w-5 text-blue-900" /> Vincular Item da Nota ao Catálogo
            </DialogTitle>
          </DialogHeader>

          {linkItemIndex !== null && parsedData && (
            <div className="space-y-4 pt-2 text-xs">
              {/* Item da Nota */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md space-y-1">
                <div className="text-[10px] uppercase font-bold text-slate-500">
                  Item Vindo da Nota Fiscal (Fornecedor: {parsedData.emitente_nome})
                </div>
                <div className="font-bold text-slate-900 text-sm">
                  {parsedData.itens[linkItemIndex].descricao}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-slate-600 font-mono text-[11px] pt-0.5">
                  <span>
                    Cód. Fornecedor: <strong>{parsedData.itens[linkItemIndex].codigo}</strong>
                  </span>
                  {parsedData.itens[linkItemIndex].ncm && (
                    <span>
                      NCM: <strong>{parsedData.itens[linkItemIndex].ncm}</strong>
                    </span>
                  )}
                  <span>
                    Un: <strong>{parsedData.itens[linkItemIndex].unidade}</strong>
                  </span>
                </div>
              </div>

              {/* Seletor INLINE (sem portal, sem listeners globais, contido dentro do dialog) */}
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-800">
                  Selecione o Produto correspondente no Catálogo *:
                </Label>
                <p className="text-[11px] text-slate-500">
                  Clique diretamente no produto desejado abaixo para vincular imediatamente.
                </p>
                <ProductPickerInline
                  products={catalogProducts}
                  selectedId={selectedCatalogProductId}
                  onSelectProduct={(productId) => {
                    setSelectedCatalogProductId(productId)
                    if (productId) {
                      handleConfirmLink(productId)
                    }
                  }}
                  placeholder="Pesquise por nome, código interno, fabricante ou NCM..."
                  disabled={savingLink}
                  maxHeight="max-h-72"
                />
                <p className="text-[11px] text-slate-500">
                  Ao vincular, esta regra será salva. Toda vez que este fornecedor emitir uma nota
                  com este mesmo código ou descrição, o ERP fará a associação automaticamente.
                </p>
              </div>

              {/* Detalhe do Produto Selecionado */}
              {selectedCatalogProductId && (
                <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-md">
                  {(() => {
                    const sel = catalogProducts.find((p) => p.id === selectedCatalogProductId)
                    if (!sel) return null
                    return (
                      <div className="space-y-1">
                        <div className="text-[10px] font-bold text-blue-900 uppercase">
                          Produto Selecionado:
                        </div>
                        <div className="font-semibold text-slate-900 text-xs">{sel.nome}</div>
                        <div className="text-[11px] font-mono text-slate-600 flex gap-3">
                          {sel.codigo && <span>Código: #{sel.codigo}</span>}
                          {sel.ncm && <span>NCM: {sel.ncm}</span>}
                          {sel.unidade && <span>Un: {sel.unidade}</span>}
                          {sel.preco_venda ? (
                            <span>Preço: {formatCurrency(sel.preco_venda)}</span>
                          ) : null}
                        </div>
                      </div>
                    )
                  })()}
                </div>
              )}

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setLinkDialogOpen(false)
                    setLinkItemIndex(null)
                  }}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={!selectedCatalogProductId || savingLink}
                  onClick={() => handleConfirmLink()}
                  className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold"
                >
                  {savingLink ? 'Salvando Vínculo...' : 'Confirmar Vínculo'}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE ALTERAR NOME DO ITEM ===================== */}
      <Dialog
        open={editNameDialogOpen}
        onOpenChange={(open) => {
          if (!open) {
            setEditNameDialogOpen(false)
            setEditNameItemIndex(null)
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Edit2 className="h-5 w-5 text-blue-900" /> Alterar Nome do Produto na Entrada
            </DialogTitle>
          </DialogHeader>

          {editNameItemIndex !== null && parsedData && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                <div className="text-[10px] uppercase font-bold text-slate-500">
                  Nome Original no XML:
                </div>
                <div className="font-medium text-slate-700 text-xs mt-0.5">
                  {parsedData.itens[editNameItemIndex].descricao}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="customItemName" className="text-xs font-bold text-slate-800">
                  Novo Nome para Entrada em Estoque *:
                </Label>
                <Input
                  id="customItemName"
                  value={tempEditedName}
                  onChange={(e) => setTempEditedName(e.target.value)}
                  placeholder="Ex: Cabo de Rede Furukawa Cat6 Azul 100m"
                  className="h-9 text-xs"
                  autoFocus
                />
                <p className="text-[11px] text-slate-500">
                  Este nome será gravado na movimentação de estoque física desta entrada.
                </p>
              </div>

              <div className="flex items-start gap-2 pt-1 p-2 bg-blue-50/50 rounded border border-blue-100">
                <Checkbox
                  id="savePrefFuture"
                  checked={savePreferenceForFuture}
                  onCheckedChange={(checked) => setSavePreferenceForFuture(Boolean(checked))}
                  className="mt-0.5"
                />
                <Label
                  htmlFor="savePrefFuture"
                  className="text-xs text-blue-950 cursor-pointer font-medium leading-relaxed"
                >
                  Salvar este nome como preferência/vínculo para as próximas notas deste mesmo
                  item/fornecedor.
                </Label>
              </div>

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setEditNameDialogOpen(false)
                    setEditNameItemIndex(null)
                  }}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  onClick={handleConfirmEditName}
                  className="bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold"
                >
                  Confirmar Alteração
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL REVISAR VENCIMENTOS (PARCELAS) ===================== */}
      <Dialog open={installmentsDialogOpen} onOpenChange={setInstallmentsDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Calendar className="h-5 w-5 text-blue-900" /> Revisar Vencimentos — NF-e{' '}
              {invoiceForInstallments?.numero_nota} ({invoiceForInstallments?.emitente_nome})
            </DialogTitle>
          </DialogHeader>

          {invoiceForInstallments && (
            <div className="space-y-4 pt-2 text-xs">
              {/* Resumo e conferência de totais */}
              {(() => {
                const totalNota = Number(invoiceForInstallments.valor_total) || 0
                const somaParcelas = installmentsList.reduce(
                  (acc, p) => acc + (Number(p.valor) || 0),
                  0,
                )
                const diferenca = Number((totalNota - somaParcelas).toFixed(2))
                const temDivergencia = Math.abs(diferenca) > 0.01

                return (
                  <div className="p-3 bg-slate-50 border rounded-lg space-y-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                      <div>
                        <div className="text-slate-500 font-medium">Nota Fiscal:</div>
                        <div className="font-bold text-slate-900 text-sm">
                          NF-e {invoiceForInstallments.numero_nota} &bull;{' '}
                          {invoiceForInstallments.emitente_nome}
                        </div>
                      </div>
                      <div className="flex items-center gap-4 text-right">
                        <div>
                          <div className="text-[10px] text-slate-400 uppercase font-bold">
                            Total da Nota
                          </div>
                          <div className="font-mono font-bold text-slate-900 text-sm">
                            {formatCurrency(totalNota)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-slate-400 uppercase font-bold">
                            Soma das Parcelas
                          </div>
                          <div
                            className={`font-mono font-bold text-sm ${
                              temDivergencia ? 'text-amber-700' : 'text-emerald-700'
                            }`}
                          >
                            {formatCurrency(somaParcelas)}
                          </div>
                        </div>
                      </div>
                    </div>

                    {temDivergencia && (
                      <div className="p-2.5 bg-amber-50 border border-amber-300 rounded text-amber-900 flex items-start gap-2">
                        <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold">
                            Atenção: A soma das parcelas diverge do total da NF-e!
                          </div>
                          <div className="text-[11px] text-amber-800">
                            Diferença de <strong>{formatCurrency(Math.abs(diferenca))}</strong> (
                            {diferenca > 0
                              ? 'falta distribuir nas parcelas'
                              : 'parcelas excedem o valor da nota'}
                            ). Você pode ajustar os valores das parcelas abaixo ou adicionar uma
                            nova.
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )
              })()}

              {/* Botão de adicionar parcela */}
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-xs">
                  Parcelas vinculadas no Contas a Pagar ({installmentsList.length}):
                </span>
                <Button
                  size="sm"
                  type="button"
                  variant="outline"
                  onClick={handleAddInstallment}
                  disabled={loadingInstallments}
                  className="text-xs border-emerald-600 text-emerald-800 hover:bg-emerald-50 h-7 gap-1 font-semibold"
                >
                  <Plus className="h-3.5 w-3.5 text-emerald-700" /> Adicionar Parcela
                </Button>
              </div>

              {/* Tabela de parcelas */}
              <div className="border rounded-lg overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="px-3 py-2">Descrição / Identificação</th>
                      <th className="px-3 py-2 w-32">Vencimento</th>
                      <th className="px-3 py-2 w-28">Valor (R$)</th>
                      <th className="px-3 py-2 w-32">Forma</th>
                      <th className="px-3 py-2 w-28">Status</th>
                      <th className="px-3 py-2 text-right w-24">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {installmentsList.map((inst) => {
                      const isSaving = savingInstallmentId === inst.id
                      const dateValue = inst.data ? inst.data.slice(0, 10) : ''

                      return (
                        <tr key={inst.id} className="hover:bg-slate-50/70">
                          {/* Descrição */}
                          <td className="px-3 py-2">
                            <Input
                              type="text"
                              value={inst.descricao}
                              onChange={(e) =>
                                handleUpdateInstallmentField(inst.id, 'descricao', e.target.value)
                              }
                              className="h-7 text-xs"
                            />
                          </td>

                          {/* Data de Vencimento */}
                          <td className="px-3 py-2">
                            <Input
                              type="date"
                              value={dateValue}
                              onChange={(e) =>
                                handleUpdateInstallmentField(
                                  inst.id,
                                  'data',
                                  e.target.value ? `${e.target.value} 00:00:00.000Z` : '',
                                )
                              }
                              className="h-7 text-xs font-mono"
                            />
                          </td>

                          {/* Valor */}
                          <td className="px-3 py-2">
                            <Input
                              type="number"
                              step="0.01"
                              value={inst.valor}
                              onChange={(e) =>
                                handleUpdateInstallmentField(
                                  inst.id,
                                  'valor',
                                  parseFloat(e.target.value) || 0,
                                )
                              }
                              className="h-7 text-xs font-mono font-bold"
                            />
                          </td>

                          {/* Forma de Pagamento */}
                          <td className="px-3 py-2">
                            <Select
                              value={inst.forma_pagamento || 'Boleto'}
                              onValueChange={(val) =>
                                handleUpdateInstallmentField(inst.id, 'forma_pagamento', val)
                              }
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Boleto">Boleto</SelectItem>
                                <SelectItem value="Pix">Pix</SelectItem>
                                <SelectItem value="Transferencia">Transferência</SelectItem>
                                <SelectItem value="Cartao">Cartão</SelectItem>
                                <SelectItem value="Dinheiro">Dinheiro</SelectItem>
                              </SelectContent>
                            </Select>
                          </td>

                          {/* Status */}
                          <td className="px-3 py-2">
                            <Select
                              value={inst.status || 'Pendente'}
                              onValueChange={(val) =>
                                handleUpdateInstallmentField(inst.id, 'status', val)
                              }
                            >
                              <SelectTrigger className="h-7 text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="Pendente">Pendente</SelectItem>
                                <SelectItem value="Pago">Pago</SelectItem>
                                <SelectItem value="Cancelado">Cancelado</SelectItem>
                              </SelectContent>
                            </Select>
                          </td>

                          {/* Ações: Salvar e Excluir */}
                          <td className="px-3 py-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                type="button"
                                variant="outline"
                                onClick={() => handleSaveInstallment(inst)}
                                disabled={isSaving || loadingInstallments}
                                title="Salvar alterações desta parcela"
                                className="h-7 w-7 p-0 border-blue-300 text-blue-900 hover:bg-blue-50"
                              >
                                <Save className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                type="button"
                                variant="ghost"
                                onClick={() => setDeleteInstallmentConfirmId(inst.id)}
                                disabled={isSaving || loadingInstallments}
                                title="Excluir parcela"
                                className="h-7 w-7 p-0 text-rose-600 hover:text-rose-800 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                    {installmentsList.length === 0 && !loadingInstallments && (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-slate-400">
                          Nenhuma parcela de Contas a Pagar vinculada a esta nota encontrada. Clique
                          em &quot;Adicionar Parcela&quot; acima para registrar os vencimentos.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {/* Confirmação de exclusão */}
              {deleteInstallmentConfirmId && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-rose-900 text-xs font-semibold">
                    <AlertTriangle className="h-4 w-4 text-rose-600" />
                    <span>Deseja realmente excluir esta parcela do Contas a Pagar?</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDeleteInstallmentConfirmId(null)}
                      className="h-7 text-xs"
                    >
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() => handleDeleteInstallment(deleteInstallmentConfirmId)}
                      className="h-7 text-xs"
                    >
                      Sim, Excluir
                    </Button>
                  </div>
                </div>
              )}

              <DialogFooter className="gap-2 pt-2 border-t">
                <Button
                  type="button"
                  onClick={() => {
                    setInstallmentsDialogOpen(false)
                    setInvoiceForInstallments(null)
                    setInstallmentsList([])
                  }}
                  className="bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold"
                >
                  Concluir / Fechar
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DETALHES DA NOTA ===================== */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Eye className="h-5 w-5 text-blue-900" /> Detalhes da Nota de Compra{' '}
              {selectedInvoice?.numero_nota}
            </DialogTitle>
          </DialogHeader>
          {selectedInvoice && (
            <div className="space-y-4 pt-2 text-xs">
              <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded border">
                <div>
                  <span className="text-slate-500 font-medium">Chave de Acesso:</span>
                  <div className="font-mono text-[11px] text-slate-800 break-all">
                    {selectedInvoice.chave_acesso}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Emitente:</span>
                  <div className="font-bold text-slate-900">{selectedInvoice.emitente_nome}</div>
                  <div className="font-mono text-[11px] text-slate-600">
                    {formatCPFCNPJ(selectedInvoice.emitente_cnpj)}
                  </div>
                </div>
                <div>
                  <span className="text-slate-500 font-medium">Data Emissão / Entrada:</span>
                  <div className="text-slate-800">
                    {formatDate(selectedInvoice.data_emissao)} (Entrada:{' '}
                    {formatDate(selectedInvoice.data_entrada || selectedInvoice.created)})
                  </div>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <span className="text-slate-500 font-medium">Valor Total da Nota:</span>
                    <div className="font-bold font-mono text-blue-900 text-sm">
                      {formatCurrency(selectedInvoice.valor_total)}
                    </div>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setDetailsDialogOpen(false)
                      handleOpenInstallmentsDialog(selectedInvoice)
                    }}
                    className="text-xs border-blue-300 text-blue-900 hover:bg-blue-50 font-medium gap-1 h-8"
                  >
                    <Calendar className="h-3.5 w-3.5 text-blue-700" /> Revisar Vencimentos
                  </Button>
                </div>
              </div>

              <div>
                <h5 className="font-bold text-slate-800 mb-2">
                  Itens da Nota &amp; Histórico de Desmembramento:
                </h5>
                <div className="max-h-72 overflow-y-auto border rounded">
                  <table className="w-full text-left">
                    <thead className="bg-slate-50 text-slate-500 font-semibold border-b">
                      <tr>
                        <th className="px-3 py-2">Item / Descrição &amp; Catálogo</th>
                        <th className="px-3 py-2 text-center">Qtd. Nota</th>
                        <th className="px-3 py-2 text-center">Desmembramento</th>
                        <th className="px-3 py-2 text-center">Entrou no Estoque?</th>
                        <th className="px-3 py-2 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedInvoice.itens_json?.map((it: any, idx: number) => {
                        const hasDesmembr = it.desmembramento?.ativo
                        const isStockOn = it.movimentar_estoque !== false
                        const hasCustomName = Boolean(
                          it.nome_personalizado && it.nome_personalizado !== it.descricao,
                        )
                        const hasCatLink = Boolean(it.produto_id || it.produto_nome)

                        return (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-medium">
                              <div className="text-slate-900 font-semibold">{it.descricao}</div>
                              <div className="text-[10px] font-mono text-slate-400">
                                Cód. Fornecedor: {it.codigo} {it.ncm ? `• NCM: ${it.ncm}` : ''}
                              </div>
                              {hasCustomName && (
                                <div className="text-[11px] text-amber-900 font-medium mt-0.5">
                                  Nome entrada: <strong>{it.nome_personalizado}</strong>
                                </div>
                              )}
                              {hasCatLink && (
                                <div className="flex items-center gap-1 text-[11px] text-blue-900 font-semibold mt-0.5">
                                  <Link2 className="h-3 w-3 text-blue-700" />
                                  <span>
                                    Catálogo:{' '}
                                    {it.produto_nome ||
                                      catalogProducts.find((p) => p.id === it.produto_id)?.nome}
                                  </span>
                                  {it.produto_codigo && (
                                    <span className="font-mono text-[10px] text-blue-700">
                                      (#{it.produto_codigo})
                                    </span>
                                  )}
                                  {it.vinculo_automatico && (
                                    <Badge className="bg-indigo-50 text-indigo-700 border-indigo-200 text-[9px] py-0 px-1 font-semibold ml-1">
                                      Auto-vinculado
                                    </Badge>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center font-mono">
                              {it.quantidade} {it.unidade}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {hasDesmembr ? (
                                <Badge className="bg-purple-100 text-purple-800 text-[10px] gap-1">
                                  <Split className="h-3 w-3" /> Fator:{' '}
                                  {it.desmembramento.fator_conversao}x (
                                  {it.desmembramento.quantidade_final}{' '}
                                  {it.desmembramento.unidade_destino})
                                </Badge>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-center">
                              {isStockOn ? (
                                <Badge className="bg-emerald-50 text-emerald-800 border-emerald-300 text-[10px]">
                                  Sim (
                                  {hasDesmembr
                                    ? `+${it.desmembramento.quantidade_final} ${it.desmembramento.unidade_destino}`
                                    : `+${it.quantidade} ${it.unidade}`}
                                  )
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-amber-800 border-amber-300 bg-amber-50 text-[10px]"
                                >
                                  Não (Despesa Direta)
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold">
                              {formatCurrency(it.subtotal)}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* DIÁLOGOS DE PAGAMENTO DE NOTAS DE SERVIÇO */}
      <ServiceInvoicePayDialog
        open={payDialogOpen}
        onOpenChange={setPayDialogOpen}
        target={payTarget}
        onSuccess={() => {
          loadData()
        }}
      />

      <ServiceInvoiceScheduleDialog
        open={scheduleDialogOpen}
        onOpenChange={setScheduleDialogOpen}
        target={scheduleTarget}
        onSuccess={() => {
          loadData()
        }}
      />
    </div>
  )
}
