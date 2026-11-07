import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProductModel,
  ProductGroupModel,
  StockMovementModel,
  StockLocationModel,
  MaterialRequestModel,
  StockDeliveryModel,
} from '@/types/erp'
import { formatCurrency, formatDate, formatDateTime } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import {
  getStockLocations,
  getCentralStockLocation,
  getTechnicianLocation,
  calculateLocationBalances,
  executeStockTransfer,
  updateLocationMinimum,
  fulfillMaterialRequest,
} from '@/services/stockLocationService'
import { listStockDeliveries } from '@/services/stockDeliveryService'
import { sortByNome } from '@/lib/sortUtils'
import { TechnicianDeliveryConfirmationDialog } from '@/components/inventory/TechnicianDeliveryConfirmationDialog'
import { StockDeliveryReceiptDialog } from '@/components/documents/StockDeliveryReceiptDialog'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import {
  Boxes,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  History,
  AlertTriangle,
  Loader2,
  Package,
  Layers,
  Info,
  CheckCircle2,
  PlusCircle,
  Tag,
  ArrowRightLeft,
  Truck,
  Building2,
  FileCheck2,
  Sliders,
  Check,
  PackageCheck,
  Printer,
  Settings2,
  Trash2,
  Edit2,
  User,
  MapPin,
  Ban,
  XCircle,
} from 'lucide-react'

type ViewFilterType = 'with_entry' | 'in_stock' | 'zero_stock' | 'all'

interface ManualEntryFormState {
  produtoId: string
  quantidade: number
  custoUnitario: number | ''
  atualizarCustoCadastro: boolean
  motivo: 'compra' | 'ajuste' | 'producao'
  data: string
  observacoes: string
  numeroNota: string
  fornecedor: string
  localizacaoDestinoId: string
}

interface QuickMovementFormState {
  produtoId: string
  tipo: 'entrada' | 'saida'
  quantidade: number
  motivo: 'compra' | 'venda' | 'ajuste' | 'perda' | 'os' | 'producao'
  data: string
  observacoes: string
  localizacaoId: string
}

interface TransferFormState {
  produtoId: string
  quantidade: number
  origemId: string
  destinoId: string
  observacoes: string
}

export default function InventoryOverview() {
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [movements, setMovements] = useState<StockMovementModel[]>([])
  const [locations, setLocations] = useState<StockLocationModel[]>([])
  const [materialRequests, setMaterialRequests] = useState<MaterialRequestModel[]>([])
  const [deliveries, setDeliveries] = useState<StockDeliveryModel[]>([])

  const [selectedLocationId, setSelectedLocationId] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('all')
  const [viewFilter, setViewFilter] = useState<ViewFilterType>('with_entry')
  const [loading, setLoading] = useState(true)

  // Modais
  const [manualEntryOpen, setManualEntryOpen] = useState(false)
  const [manualEntrySubmitting, setManualEntrySubmitting] = useState(false)
  const [manualEntryForm, setManualEntryForm] = useState<ManualEntryFormState>({
    produtoId: '',
    quantidade: 1,
    custoUnitario: '',
    atualizarCustoCadastro: true,
    motivo: 'compra',
    data: new Date().toISOString().slice(0, 10),
    observacoes: '',
    numeroNota: '',
    fornecedor: '',
    localizacaoDestinoId: '',
  })

  const [movementModalOpen, setMovementModalOpen] = useState(false)
  const [movementSubmitting, setMovementSubmitting] = useState(false)
  const [movData, setMovData] = useState<QuickMovementFormState>({
    produtoId: '',
    tipo: 'entrada',
    quantidade: 1,
    motivo: 'compra',
    data: new Date().toISOString().slice(0, 10),
    observacoes: '',
    localizacaoId: '',
  })

  // Modal 3: Transferência entre localizações (Estoque Central <-> Carros)
  const [transferModalOpen, setTransferModalOpen] = useState(false)
  const [transferSubmitting, setTransferSubmitting] = useState(false)
  const [transferForm, setTransferForm] = useState<TransferFormState>({
    produtoId: '',
    quantidade: 1,
    origemId: '',
    destinoId: '',
    observacoes: '',
  })

  // Modal 4: Gerenciar Estoque Mínimo Local
  const [minModalOpen, setMinModalOpen] = useState(false)
  const [minSubmitting, setMinSubmitting] = useState(false)
  const [minForm, setMinForm] = useState<{
    produtoId: string
    locationId: string
    minimo: number
  }>({
    produtoId: '',
    locationId: '',
    minimo: 0,
  })

  // Modal 5: Solicitações de Materiais
  const [requestsModalOpen, setRequestsModalOpen] = useState(false)
  const [fulfillingRequestId, setFulfillingRequestId] = useState<string | null>(null)

  // Modais de Entregas e Termo de Recebimento (v0.0.93)
  const [deliveriesModalOpen, setDeliveriesModalOpen] = useState(false)
  const [selectedDeliveryToConfirm, setSelectedDeliveryToConfirm] =
    useState<StockDeliveryModel | null>(null)
  const [confirmDeliveryDialogOpen, setConfirmDeliveryDialogOpen] = useState(false)
  const [selectedDeliveryReceipt, setSelectedDeliveryReceipt] = useState<StockDeliveryModel | null>(
    null,
  )

  // Estado para exclusão de entrega pendente
  const [deliveryToDelete, setDeliveryToDelete] = useState<StockDeliveryModel | null>(null)
  const [deletingDelivery, setDeletingDelivery] = useState(false)
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false)

  // Modal 6: Gestão Manual de Localizações (Criar / Editar / Excluir)
  const [manageLocationsOpen, setManageLocationsOpen] = useState(false)
  const [locationFormOpen, setLocationFormOpen] = useState(false)
  const [editingLocation, setEditingLocation] = useState<StockLocationModel | null>(null)
  const [locationSubmitting, setLocationSubmitting] = useState(false)
  const [allUsersList, setAllUsersList] = useState<{ id: string; name: string; email: string }[]>(
    [],
  )
  const [locationFormData, setLocationFormData] = useState<{
    nome: string
    tipo: 'veiculo' | 'tecnico' | 'deposito'
    responsavel_tecnico: string
    veiculo_placa: string
    veiculo_modelo: string
    descricao: string
  }>({
    nome: '',
    tipo: 'veiculo',
    responsavel_tecnico: '',
    veiculo_placa: '',
    veiculo_modelo: '',
    descricao: '',
  })

  // Modal de confirmação de exclusão ou alerta de movimentos de localização
  const [locationToDelete, setLocationToDelete] = useState<StockLocationModel | null>(null)
  const [deleteLocationHasMovements, setDeleteLocationHasMovements] = useState(false)
  const [deleteLocationMovementsCount, setDeleteLocationMovementsCount] = useState(0)
  const [deletingLocation, setDeletingLocation] = useState(false)
  const [transferringBeforeDelete, setTransferringBeforeDelete] = useState(false)

  // Modal de Exclusão de Item do Estoque (Zeramento de saldo com justificativa obrigatória)
  const [itemToDeleteStock, setItemToDeleteStock] = useState<ProductModel | null>(null)
  const [deleteStockJustification, setDeleteStockJustification] = useState('')
  const [deleteStockSubmitting, setDeleteStockSubmitting] = useState(false)

  const { user, hasPermission, canMoveStock, isTecnico, isFuncionarioOnly, isAdmin, isGestor } =
    useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [prodsRes, grpsRes, movsRes, locsRes, reqsRes, delivsRes, usersRes] = await Promise.all(
        [
          pb.collection('products').getFullList<ProductModel>({
            filter: 'tipo = "Produto"',
            sort: 'nome',
            expand: 'grupo',
          }),
          pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
          pb.collection('stock_movements').getFullList<StockMovementModel>({
            sort: '-data,-created',
            expand: 'produto,usuario,localizacao_origem,localizacao_destino',
          }),
          pb.collection('stock_locations').getFullList<StockLocationModel>({
            sort: 'tipo,nome',
            expand: 'responsavel_tecnico',
          }),
          pb.collection('material_requests').getFullList<MaterialRequestModel>({
            sort: '-created',
            expand: 'ordem_servico,proposta,tecnico,localizacao_destino',
          }),
          listStockDeliveries({ status: 'all' }),
          pb
            .collection('users')
            .getFullList({ sort: 'name' })
            .catch(() => []),
        ],
      )

      setProducts(sortByNome(prodsRes, (p) => p.nome))
      setGroups(sortByNome(grpsRes, (g) => g.nome))
      setMovements(movsRes)
      setLocations(locsRes)
      setMaterialRequests(reqsRes)
      setDeliveries(delivsRes)
      setAllUsersList(
        usersRes.map((u: any) => ({
          id: u.id,
          name: u.name || u.email,
          email: u.email,
        })),
      )

      // Regra de Permissão e Técnico:
      // Se for técnico comum (não admin/gestor/coordenador), seleciona automaticamente a localização dele
      if (isTecnico && !canMoveStock && user?.id) {
        const userLoc = locsRes.find((l) => l.responsavel_tecnico === user.id)
        if (userLoc) {
          setSelectedLocationId(userLoc.id)
        }
      }
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar estoque', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Localização Central
  const centralLocation = useMemo(() => {
    return locations.find((l) => l.tipo === 'central') || null
  }, [locations])

  // Localização atualmente selecionada no dropdown
  const currentLocation = useMemo(() => {
    if (selectedLocationId === 'all') return null
    return locations.find((l) => l.id === selectedLocationId) || null
  }, [locations, selectedLocationId])

  // Localizações visíveis no seletor para o usuário:
  // Se for técnico restrito, ele só deve ver e acessar a própria localização (carro)
  const availableLocations = useMemo(() => {
    if (!canMoveStock && isTecnico && user?.id) {
      const myLoc = locations.filter((l) => l.responsavel_tecnico === user.id)
      if (myLoc.length > 0) return myLoc
    }
    return locations
  }, [locations, canMoveStock, isTecnico, user])

  // Saldos calculados conforme a localização selecionada
  const stockSummaries = useMemo(() => {
    return calculateLocationBalances(movements, products, currentLocation)
  }, [movements, products, currentLocation])

  // KPIs calculados para a visualização atual
  const kpis = useMemo(() => {
    let itensComEntrada = 0
    let itensComSaldoPositivo = 0
    let valorTotalEstoque = 0
    let abaixoMinimo = 0

    products.forEach((p) => {
      const sum = stockSummaries[p.id]
      if (sum && sum.hasEntrada) {
        itensComEntrada++
        if (sum.saldo > 0) {
          itensComSaldoPositivo++
          valorTotalEstoque += (p.custo_unitario || 0) * sum.saldo
        }
        if (sum.abaixoDoMinimo) {
          abaixoMinimo++
        }
      }
    })

    const currentMonth = new Date().toISOString().slice(0, 7)
    const movMes = movements.filter((m) => {
      const matchesMonth = m.data?.startsWith(currentMonth) || m.created?.startsWith(currentMonth)
      if (!matchesMonth) return false
      if (!currentLocation) return true
      return (
        m.localizacao_origem === currentLocation.id || m.localizacao_destino === currentLocation.id
      )
    }).length

    return {
      itensComEntrada,
      itensComSaldoPositivo,
      totalCatalogo: products.length,
      valorTotalEstoque,
      abaixoMinimo,
      movMes,
    }
  }, [products, stockSummaries, movements, currentLocation])

  // Filtro de listagem
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const sum = stockSummaries[p.id]
      const hasEntrada = Boolean(sum?.hasEntrada)
      const saldo = sum?.saldo ?? 0

      if (viewFilter === 'with_entry' && !hasEntrada) return false
      if (viewFilter === 'in_stock' && (!hasEntrada || saldo <= 0)) return false
      if (viewFilter === 'zero_stock' && (!hasEntrada || saldo !== 0)) return false

      const matchesSearch =
        p.nome.toLowerCase().includes(search.toLowerCase()) ||
        p.codigo.toLowerCase().includes(search.toLowerCase()) ||
        (p.fornecedor_padrao || '').toLowerCase().includes(search.toLowerCase()) ||
        (p.fabricante || '').toLowerCase().includes(search.toLowerCase())

      const matchesGroup = selectedGroup === 'all' || p.grupo === selectedGroup

      return matchesSearch && matchesGroup
    })
  }, [products, stockSummaries, viewFilter, search, selectedGroup])

  // Contadores para abas de visualização
  const filterCounts = useMemo(() => {
    let withEntryCount = 0
    let inStockCount = 0
    let zeroStockCount = 0

    products.forEach((p) => {
      const sum = stockSummaries[p.id]
      if (sum?.hasEntrada) {
        withEntryCount++
        if (sum.saldo > 0) inStockCount++
        if (sum.saldo === 0) zeroStockCount++
      }
    })

    return {
      withEntryCount,
      inStockCount,
      zeroStockCount,
      allCount: products.length,
    }
  }, [products, stockSummaries])

  // Solicitações pendentes
  const pendingRequestsCount = useMemo(() => {
    return materialRequests.filter((r) => r.status === 'Pendente').length
  }, [materialRequests])

  // Entregas pendentes para o técnico atual (ou gerais)
  const pendingDeliveriesCount = useMemo(() => {
    return deliveries.filter((d) => {
      if (d.status !== 'pendente') return false
      if (isTecnico && !canMoveStock && user?.id) {
        return d.tecnico === user.id
      }
      return true
    }).length
  }, [deliveries, isTecnico, canMoveStock, user])

  // ==================== FLUXO: ENTRADA MANUAL ====================
  // Regra 1: "Todos os materiais entram prioritariamente no estoque central e serão movimentados para os outros estoques conforme o caso."
  const handleOpenManualEntry = (prodId?: string) => {
    const targetProd = prodId ? products.find((p) => p.id === prodId) : products[0] || null
    const central = centralLocation || locations[0]

    setManualEntryForm({
      produtoId: targetProd?.id || '',
      quantidade: 1,
      custoUnitario: targetProd?.custo_unitario ? targetProd.custo_unitario : '',
      atualizarCustoCadastro: true,
      motivo: 'compra',
      data: new Date().toISOString().slice(0, 10),
      observacoes: '',
      numeroNota: '',
      fornecedor: targetProd?.fornecedor_padrao || '',
      localizacaoDestinoId: central ? central.id : '',
    })
    setManualEntryOpen(true)
  }

  const handleSaveManualEntry = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualEntryForm.produtoId) {
      toast({
        title: 'Selecione o produto',
        description: 'É necessário escolher qual item do catálogo receberá a entrada.',
        variant: 'destructive',
      })
      return
    }

    if (!manualEntryForm.quantidade || manualEntryForm.quantidade <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe uma quantidade de entrada maior que zero.',
        variant: 'destructive',
      })
      return
    }

    setManualEntrySubmitting(true)
    try {
      const targetProd = products.find((p) => p.id === manualEntryForm.produtoId)
      const custoNum =
        typeof manualEntryForm.custoUnitario === 'number'
          ? manualEntryForm.custoUnitario
          : parseFloat(String(manualEntryForm.custoUnitario)) || 0

      const destLoc =
        locations.find((l) => l.id === manualEntryForm.localizacaoDestinoId) || centralLocation

      const obsParts: string[] = []
      if (manualEntryForm.numeroNota.trim()) {
        obsParts.push(`NF: ${manualEntryForm.numeroNota.trim()}`)
      }
      if (manualEntryForm.fornecedor.trim()) {
        obsParts.push(`Fornecedor: ${manualEntryForm.fornecedor.trim()}`)
      }
      if (custoNum > 0) {
        obsParts.push(`Custo unit: ${formatCurrency(custoNum)}`)
      }
      if (destLoc) {
        obsParts.push(`Entrada em: ${destLoc.nome}`)
      }
      if (manualEntryForm.observacoes.trim()) {
        obsParts.push(manualEntryForm.observacoes.trim())
      }
      const obsFinal =
        `Entrada manual no estoque` + (obsParts.length > 0 ? ` (${obsParts.join(' | ')})` : '')

      // 1. Gravar registro em stock_movements com destino prioritário no Central
      await pb.collection('stock_movements').create({
        produto: manualEntryForm.produtoId,
        tipo: 'entrada',
        quantidade: Number(manualEntryForm.quantidade),
        motivo: manualEntryForm.motivo,
        data: new Date(manualEntryForm.data + 'T12:00:00.000Z').toISOString(),
        localizacao_destino: destLoc?.id || null,
        observacoes: obsFinal,
        usuario: user?.id || null,
      })

      // 2. Atualizar custo se marcado
      if (manualEntryForm.atualizarCustoCadastro && targetProd) {
        const updatePayload: Partial<ProductModel> = {}
        if (custoNum > 0) {
          updatePayload.custo_unitario = custoNum
          updatePayload.ultimo_preco_pago = custoNum
        }
        if (manualEntryForm.fornecedor.trim()) {
          updatePayload.fornecedor_padrao = manualEntryForm.fornecedor.trim()
        }
        if (Object.keys(updatePayload).length > 0) {
          await pb.collection('products').update(targetProd.id, updatePayload)
        }
      }

      toast({
        title: 'Entrada registrada com sucesso!',
        description: `${manualEntryForm.quantidade} ${targetProd?.unidade_medida || 'UN'} de "${targetProd?.nome}" adicionados ao ${destLoc?.nome || 'Estoque Central'}.`,
      })

      setManualEntryOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao registrar entrada manual',
        description: err?.message || 'Falha ao salvar no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setManualEntrySubmitting(false)
    }
  }

  // ==================== FLUXO: MOVIMENTAÇÃO RÁPIDA (SAÍDA / ENTRADA) ====================
  const handleOpenQuickMovement = (prodId?: string, tipo: 'entrada' | 'saida' = 'saida') => {
    const locId = currentLocation ? currentLocation.id : centralLocation?.id || ''
    setMovData({
      produtoId: prodId || (products[0] ? products[0].id : ''),
      tipo,
      quantidade: 1,
      motivo: tipo === 'entrada' ? 'compra' : 'ajuste',
      data: new Date().toISOString().slice(0, 10),
      observacoes: '',
      localizacaoId: locId,
    })
    setMovementModalOpen(true)
  }

  const handleSaveQuickMovement = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!movData.produtoId || movData.quantidade <= 0) {
      toast({
        title: 'Atenção',
        description: 'Informe o produto e uma quantidade válida.',
        variant: 'destructive',
      })
      return
    }

    setMovementSubmitting(true)
    try {
      const targetLoc = locations.find((l) => l.id === movData.localizacaoId) || centralLocation
      const isEntrada = movData.tipo === 'entrada'

      await pb.collection('stock_movements').create({
        produto: movData.produtoId,
        tipo: movData.tipo,
        quantidade: Number(movData.quantidade),
        motivo: movData.motivo,
        data: new Date(movData.data + 'T12:00:00.000Z').toISOString(),
        localizacao_origem: !isEntrada ? targetLoc?.id || null : null,
        localizacao_destino: isEntrada ? targetLoc?.id || null : null,
        observacoes: `${movData.observacoes || ''}${targetLoc ? ` [${targetLoc.nome}]` : ''}`,
        usuario: user?.id || null,
      })

      toast({ title: 'Movimentação realizada com sucesso!' })
      setMovementModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao movimentar', description: err?.message, variant: 'destructive' })
    } finally {
      setMovementSubmitting(false)
    }
  }

  // ==================== FLUXO: TRANSFERÊNCIA ENTRE LOCALIZAÇÕES ====================
  // Regra 3: A transferência tem que ser manual, permitida atualmente a gestores, administradores, coordenadores e supervisores
  const handleOpenTransferModal = (prodId?: string) => {
    const defaultOrigem = centralLocation?.id || (locations[0]?.id ?? '')
    const defaultDestino = locations.find((l) => l.id !== defaultOrigem)?.id || ''

    setTransferForm({
      produtoId: prodId || (products[0]?.id ?? ''),
      quantidade: 1,
      origemId: defaultOrigem,
      destinoId: defaultDestino,
      observacoes: '',
    })
    setTransferModalOpen(true)
  }

  const handleExecuteTransfer = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!canMoveStock) {
      toast({
        title: 'Permissão negada',
        description:
          'Apenas Administradores, Gestores, Supervisores e usuários com permissão "Movimentar Estoque" podem realizar transferências manuais.',
        variant: 'destructive',
      })
      return
    }

    if (!transferForm.produtoId) {
      toast({ title: 'Selecione o produto', variant: 'destructive' })
      return
    }
    if (!transferForm.origemId || !transferForm.destinoId) {
      toast({ title: 'Selecione a origem e o destino', variant: 'destructive' })
      return
    }
    if (transferForm.origemId === transferForm.destinoId) {
      toast({ title: 'A origem e o destino devem ser diferentes', variant: 'destructive' })
      return
    }
    if (transferForm.quantidade <= 0) {
      toast({ title: 'Quantidade deve ser maior que zero', variant: 'destructive' })
      return
    }

    setTransferSubmitting(true)
    try {
      const res = await executeStockTransfer({
        produtoId: transferForm.produtoId,
        quantidade: Number(transferForm.quantidade),
        origemId: transferForm.origemId,
        destinoId: transferForm.destinoId,
        observacoes: transferForm.observacoes,
        usuarioId: user?.id,
      })

      toast({
        title: 'Transferência Concluída!',
        description: res.message,
      })
      setTransferModalOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro na transferência',
        description: err?.message || 'Falha ao registrar transferência de estoque.',
        variant: 'destructive',
      })
    } finally {
      setTransferSubmitting(false)
    }
  }

  // ==================== FLUXO: CONFIGURAR ESTOQUE MÍNIMO LOCAL ====================
  const handleOpenMinModal = (prodId: string) => {
    const locId =
      currentLocation?.id ||
      locations.find((l) => l.tipo === 'veiculo')?.id ||
      locations[0]?.id ||
      ''
    const locObj = locations.find((l) => l.id === locId)
    const currentMin =
      locObj?.minimos_config?.[prodId] ??
      (products.find((p) => p.id === prodId)?.estoque_minimo || 0)

    setMinForm({
      produtoId: prodId,
      locationId: locId,
      minimo: currentMin,
    })
    setMinModalOpen(true)
  }

  const handleSaveMinModal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!minForm.produtoId || !minForm.locationId) return

    setMinSubmitting(true)
    try {
      await updateLocationMinimum(minForm.locationId, minForm.produtoId, minForm.minimo)
      toast({
        title: 'Estoque mínimo atualizado!',
        description: 'Nível mínimo configurado para este local com sucesso.',
      })
      setMinModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar mínimo',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setMinSubmitting(false)
    }
  }

  // ==================== FLUXO: EXCLUIR TRANSFERÊNCIA/ENTREGA PENDENTE ====================
  const handleDeletePendingDelivery = async () => {
    if (!deliveryToDelete) return
    setDeletingDelivery(true)
    try {
      const { deletePendingDelivery } = await import('@/services/stockDeliveryService')
      await deletePendingDelivery(deliveryToDelete.id)
      toast({
        title: 'Transferência excluída!',
        description: `A transferência ${deliveryToDelete.numero || deliveryToDelete.id} foi excluída com sucesso.`,
      })
      setDeliveryToDelete(null)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao excluir transferência',
        description: err?.message || 'Falha ao excluir transferência pendente.',
        variant: 'destructive',
      })
    } finally {
      setDeletingDelivery(false)
    }
  }

  // ==================== FLUXO: GESTÃO MANUAL DE LOCALIZAÇÕES ====================
  const canManageLocations = isAdmin || isGestor

  const handleOpenCreateLocation = () => {
    setEditingLocation(null)
    setLocationFormData({
      nome: '',
      tipo: 'veiculo',
      responsavel_tecnico: '',
      veiculo_placa: '',
      veiculo_modelo: '',
      descricao: '',
    })
    setLocationFormOpen(true)
  }

  const handleOpenEditLocation = (loc: StockLocationModel) => {
    if (loc.tipo === 'central') {
      toast({
        title: 'Estoque Central é fixo',
        description: 'O Estoque Central é a matriz padrão e não pode ser editado nem excluído.',
      })
      return
    }
    setEditingLocation(loc)
    setLocationFormData({
      nome: loc.nome,
      tipo: (loc.tipo as any) === 'central' ? 'deposito' : (loc.tipo as any),
      responsavel_tecnico: loc.responsavel_tecnico || '',
      veiculo_placa: loc.veiculo_placa || '',
      veiculo_modelo: loc.veiculo_modelo || '',
      descricao: loc.descricao || '',
    })
    setLocationFormOpen(true)
  }

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!locationFormData.nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome da localização de estoque.',
        variant: 'destructive',
      })
      return
    }

    setLocationSubmitting(true)
    try {
      const payload: any = {
        nome: locationFormData.nome.trim(),
        tipo: locationFormData.tipo,
        responsavel_tecnico: locationFormData.responsavel_tecnico || null,
        veiculo_placa:
          locationFormData.tipo === 'veiculo'
            ? locationFormData.veiculo_placa.trim().toUpperCase()
            : '',
        veiculo_modelo:
          locationFormData.tipo === 'veiculo' ? locationFormData.veiculo_modelo.trim() : '',
        descricao: locationFormData.descricao.trim(),
        ativo: true,
      }

      if (editingLocation) {
        await pb.collection('stock_locations').update(editingLocation.id, payload)
        toast({
          title: 'Localização atualizada',
          description: `A localização "${payload.nome}" foi atualizada com sucesso.`,
        })
      } else {
        await pb.collection('stock_locations').create(payload)
        toast({
          title: 'Localização criada',
          description: `A localização "${payload.nome}" foi cadastrada com sucesso.`,
        })
      }

      setLocationFormOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar localização',
        description: err?.message || 'Falha ao salvar dados no banco.',
        variant: 'destructive',
      })
    } finally {
      setLocationSubmitting(false)
    }
  }

  const handleCheckDeleteLocation = (loc: StockLocationModel) => {
    if (loc.tipo === 'central') {
      toast({
        title: 'Não é permitido excluir o Estoque Central',
        description: 'O Estoque Central é a matriz permanente do sistema.',
        variant: 'destructive',
      })
      return
    }

    // Contar movimentos associados a esta localização
    const relatedMovements = movements.filter(
      (m) => m.localizacao_origem === loc.id || m.localizacao_destino === loc.id,
    )
    const count = relatedMovements.length

    setLocationToDelete(loc)
    setDeleteLocationHasMovements(count > 0)
    setDeleteLocationMovementsCount(count)
  }

  const handleDeleteLocationDirectly = async () => {
    if (!locationToDelete) return
    setDeletingLocation(true)
    try {
      await pb.collection('stock_locations').delete(locationToDelete.id)
      toast({
        title: 'Localização excluída',
        description: `A localização "${locationToDelete.nome}" foi excluída com sucesso.`,
      })
      if (selectedLocationId === locationToDelete.id) {
        setSelectedLocationId('all')
      }
      setLocationToDelete(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir localização',
        description: err?.message || 'Falha ao remover a localização.',
        variant: 'destructive',
      })
    } finally {
      setDeletingLocation(false)
    }
  }

  const handleTransferAndDeactivateLocation = async () => {
    if (!locationToDelete || !centralLocation) return
    setTransferringBeforeDelete(true)
    try {
      // 1. Re-apontar movimentos dessa localização para o Estoque Central
      const relatedMovements = movements.filter(
        (m) =>
          m.localizacao_origem === locationToDelete.id ||
          m.localizacao_destino === locationToDelete.id,
      )

      for (const m of relatedMovements) {
        const updatePayload: any = {}
        if (m.localizacao_origem === locationToDelete.id) {
          updatePayload.localizacao_origem = centralLocation.id
          updatePayload.observacoes =
            `${m.observacoes || ''} [Migrado de ${locationToDelete.nome} para Central]`.trim()
        }
        if (m.localizacao_destino === locationToDelete.id) {
          updatePayload.localizacao_destino = centralLocation.id
          updatePayload.observacoes =
            `${m.observacoes || ''} [Migrado de ${locationToDelete.nome} para Central]`.trim()
        }
        await pb.collection('stock_movements').update(m.id, updatePayload)
      }

      // 2. Agora excluir a localização
      await pb.collection('stock_locations').delete(locationToDelete.id)

      toast({
        title: 'Movimentos transferidos e localização removida',
        description: `${relatedMovements.length} movimentação(ões) foram transferidas para o Estoque Central e "${locationToDelete.nome}" foi removida.`,
      })
      if (selectedLocationId === locationToDelete.id) {
        setSelectedLocationId('all')
      }
      setLocationToDelete(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro na transferência',
        description: err?.message || 'Falha ao re-apontar movimentações.',
        variant: 'destructive',
      })
    } finally {
      setTransferringBeforeDelete(false)
    }
  }

  // ==================== FLUXO: EXCLUIR ITEM DO ESTOQUE (ZERAMENTO DE SALDO COM AUDITORIA) ====================
  const handleOpenDeleteItemStockModal = (product: ProductModel) => {
    if (!canMoveStock) {
      toast({
        title: 'Permissão negada',
        description:
          'Você precisa da permissão "Movimentar Estoque" para zerar/excluir item do estoque.',
        variant: 'destructive',
      })
      return
    }
    setItemToDeleteStock(product)
    setDeleteStockJustification('')
  }

  const handleConfirmDeleteItemStock = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!canMoveStock) {
      toast({
        title: 'Permissão negada',
        description: 'Apenas usuários autorizados podem zerar/excluir itens do estoque.',
        variant: 'destructive',
      })
      return
    }

    if (!itemToDeleteStock) return

    const trimmedJustification = deleteStockJustification.trim()
    if (!trimmedJustification) {
      toast({
        title: 'Justificativa obrigatória',
        description:
          'Por favor, informe uma justificativa válida para a exclusão/zeramento do item.',
        variant: 'destructive',
      })
      return
    }

    setDeleteStockSubmitting(true)
    try {
      const now = new Date()
      const nowIso = now.toISOString()
      const formattedTimestamp = formatDateTime(nowIso)
      const actorName = user?.name || user?.email || 'Usuário do Sistema'

      const obsFinal = `[EXCLUSÃO DE ITEM / ZERAMENTO DE ESTOQUE] Justificativa: "${trimmedJustification}" | Realizado por: ${actorName} em ${formattedTimestamp}`

      if (currentLocation) {
        // Visão de uma localização específica: zerar saldo nesta localização
        const sum = stockSummaries[itemToDeleteStock.id]
        const saldoLocal = sum?.saldo ?? 0

        if (saldoLocal > 0) {
          await pb.collection('stock_movements').create({
            produto: itemToDeleteStock.id,
            tipo: 'saida',
            quantidade: saldoLocal,
            motivo: 'ajuste',
            data: nowIso,
            localizacao_origem: currentLocation.id,
            observacoes: obsFinal,
            usuario: user?.id || null,
          })
        }
      } else {
        // Visão consolidada (todos os estoques): calcular e zerar o saldo positivo em cada localização
        // Assim o saldo real zera em todas as localizações e o consolidado zera com histórico individualizado por estoque
        const locationsToZero: Array<{ locId: string; saldo: number }> = []

        locations.forEach((loc) => {
          const locSummary = calculateLocationBalances(movements, [itemToDeleteStock], loc)
          const locSaldo = locSummary[itemToDeleteStock.id]?.saldo ?? 0
          if (locSaldo > 0) {
            locationsToZero.push({ locId: loc.id, saldo: locSaldo })
          }
        })

        if (locationsToZero.length > 0) {
          for (const item of locationsToZero) {
            await pb.collection('stock_movements').create({
              produto: itemToDeleteStock.id,
              tipo: 'saida',
              quantidade: item.saldo,
              motivo: 'ajuste',
              data: nowIso,
              localizacao_origem: item.locId,
              observacoes: obsFinal,
              usuario: user?.id || null,
            })
          }
        } else {
          // Se não há saldos positivos em locais específicos mas há saldo global
          const globalSum = stockSummaries[itemToDeleteStock.id]
          const globalSaldo = globalSum?.saldo ?? 0
          if (globalSaldo > 0) {
            await pb.collection('stock_movements').create({
              produto: itemToDeleteStock.id,
              tipo: 'saida',
              quantidade: globalSaldo,
              motivo: 'ajuste',
              data: nowIso,
              localizacao_origem: centralLocation?.id || null,
              observacoes: obsFinal,
              usuario: user?.id || null,
            })
          }
        }
      }

      toast({
        title: 'Item excluído do estoque com sucesso!',
        description: `O saldo de "${itemToDeleteStock.nome}" foi zerado com registro compensatório e auditoria de justificativa.`,
      })

      setItemToDeleteStock(null)
      setDeleteStockJustification('')
      await loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao zerar estoque do item',
        description: err?.message || 'Falha ao salvar movimento compensatório de saída.',
        variant: 'destructive',
      })
    } finally {
      setDeleteStockSubmitting(false)
    }
  }

  // ==================== FLUXO: ATENDER SOLICITAÇÃO DE MATERIAIS ====================
  const handleFulfillRequest = async (solicitacaoId: string) => {
    if (!canMoveStock) {
      toast({
        title: 'Permissão negada',
        description: 'Você precisa da permissão "Movimentar Estoque" para atender solicitações.',
        variant: 'destructive',
      })
      return
    }

    setFulfillingRequestId(solicitacaoId)
    try {
      const res = await fulfillMaterialRequest({
        solicitacaoId,
        usuarioId: user?.id || '',
      })
      toast({
        title: 'Solicitação Atendida!',
        description: res.message,
      })
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao atender solicitação',
        description: err?.message || 'Não foi possível completar a transferência dos itens.',
        variant: 'destructive',
      })
    } finally {
      setFulfillingRequestId(null)
    }
  }

  const selectedProdForManual = products.find((p) => p.id === manualEntryForm.produtoId)

  return (
    <div className="space-y-6">
      {/* Header com Localização e Botões */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Controle de Estoque Multi-Localização
            </h2>
            <Badge className="bg-teal-50 text-teal-800 border-teal-200 text-[10px] font-mono">
              {currentLocation ? currentLocation.nome : 'Visão Consolidada'}
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Estoque Central prioritário, veículos/técnicos com saldos independentes e alertas de
            nível mínimo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Botão de Entregas e Termo de Recebimento (v0.0.93) */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setDeliveriesModalOpen(true)}
            className={`text-xs ${
              pendingDeliveriesCount > 0
                ? 'border-teal-500 bg-teal-50 text-teal-900 font-semibold ring-1 ring-teal-400'
                : 'border-slate-300 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <PackageCheck className="mr-1.5 h-3.5 w-3.5 text-teal-700" />
            Entregas e Termos
            {pendingDeliveriesCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 bg-teal-700 text-white text-[10px] rounded-full font-bold">
                {pendingDeliveriesCount} pendente{pendingDeliveriesCount > 1 ? 's' : ''}
              </span>
            )}
          </Button>

          {/* Botão de Solicitações de Materiais */}
          <Button
            size="sm"
            variant="outline"
            onClick={() => setRequestsModalOpen(true)}
            className="text-xs border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100"
          >
            <FileCheck2 className="mr-1.5 h-3.5 w-3.5 text-amber-700" />
            Solicitações
            {pendingRequestsCount > 0 && (
              <span className="ml-1.5 px-1.5 py-0.2 bg-amber-600 text-white text-[10px] rounded-full font-bold">
                {pendingRequestsCount}
              </span>
            )}
          </Button>

          <Link to="/estoque/movimentacoes">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <History className="mr-1.5 h-3.5 w-3.5" /> Histórico
            </Button>
          </Link>

          {/* Botão de Transferência (Controlado por canMoveStock) */}
          {canMoveStock && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenTransferModal()}
              className="text-xs border-teal-600 text-teal-800 bg-teal-50 hover:bg-teal-100 font-medium"
            >
              <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Transferir
            </Button>
          )}

          {/* Botão NOVO: Acrescentar Estoque / Gerenciar Localizações (Restrito a Admin/Gestor) */}
          {canManageLocations && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setManageLocationsOpen(true)}
              className="text-xs border-blue-900/40 text-blue-950 bg-blue-50/70 hover:bg-blue-100 font-medium"
              title="Criar, renomear, editar e excluir localizações de estoque (Veículos, Técnicos, Depósitos)"
            >
              <Boxes className="mr-1.5 h-3.5 w-3.5 text-blue-900" />
              Localizações de Estoque
            </Button>
          )}

          {hasPermission('estoque', 'create') && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleOpenQuickMovement()}
                className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <ArrowUpRight className="mr-1.5 h-3.5 w-3.5 text-rose-600" /> Registrar Saída
              </Button>
              <Button
                size="sm"
                onClick={() => handleOpenManualEntry()}
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-sm"
              >
                <PlusCircle className="mr-1.5 h-4 w-4" /> Dar Entrada no Item
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Seletor de Localização (Estoque Central + Carros dos Técnicos + Depósitos) */}
      <Card className="border-teal-200 bg-linear-to-r from-teal-50/70 via-white to-slate-50/50 shadow-xs">
        <CardContent className="p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-teal-700 text-white flex items-center justify-center shrink-0 shadow-xs">
              {currentLocation?.tipo === 'central' ? (
                <Building2 className="h-5 w-5" />
              ) : currentLocation?.tipo === 'veiculo' ? (
                <Truck className="h-5 w-5" />
              ) : currentLocation?.tipo === 'tecnico' ? (
                <User className="h-5 w-5" />
              ) : (
                <Boxes className="h-5 w-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-900 block">
                  Localização Ativa
                </span>
                {currentLocation && (
                  <Badge
                    variant="outline"
                    className={`text-[10px] px-1.5 py-0 font-medium ${
                      currentLocation.tipo === 'central'
                        ? 'bg-blue-50 text-blue-800 border-blue-200'
                        : currentLocation.tipo === 'veiculo'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : currentLocation.tipo === 'tecnico'
                            ? 'bg-purple-50 text-purple-800 border-purple-200'
                            : 'bg-slate-50 text-slate-700 border-slate-200'
                    }`}
                  >
                    {currentLocation.tipo === 'central'
                      ? 'Matriz Central'
                      : currentLocation.tipo === 'veiculo'
                        ? 'Veículo / Carro'
                        : currentLocation.tipo === 'tecnico'
                          ? 'Técnico Responsável'
                          : 'Depósito'}
                  </Badge>
                )}
              </div>
              <span className="text-sm font-bold text-slate-900">
                {currentLocation ? currentLocation.nome : 'Todos os Estoques (Geral da Empresa)'}
              </span>
              {currentLocation?.veiculo_placa && (
                <span className="text-[11px] text-slate-500 font-mono ml-2">
                  [Placa: {currentLocation.veiculo_placa}]
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-2 min-w-[260px]">
              <Label className="text-xs font-medium text-slate-600 shrink-0">Filtrar Local:</Label>
              <Select
                value={selectedLocationId}
                onValueChange={(val) => setSelectedLocationId(val)}
              >
                <SelectTrigger className="h-9 text-xs bg-white border-teal-300">
                  <SelectValue placeholder="Selecione o local..." />
                </SelectTrigger>
                <SelectContent>
                  {/* Apenas usuários gestores/admins podem ver o consolidado geral */}
                  {canMoveStock && (
                    <SelectItem value="all">🌐 Consolidado (Todos os Estoques)</SelectItem>
                  )}
                  {availableLocations.map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      <div className="flex items-center gap-1.5">
                        {loc.tipo === 'central' ? (
                          <Building2 className="h-3.5 w-3.5 text-blue-900" />
                        ) : loc.tipo === 'veiculo' ? (
                          <Truck className="h-3.5 w-3.5 text-teal-700" />
                        ) : loc.tipo === 'tecnico' ? (
                          <User className="h-3.5 w-3.5 text-purple-700" />
                        ) : (
                          <Boxes className="h-3.5 w-3.5 text-slate-500" />
                        )}
                        <span>{loc.nome}</span>
                        {loc.expand?.responsavel_tecnico && (
                          <span className="text-[11px] text-slate-400">
                            (
                            {loc.expand.responsavel_tecnico.name ||
                              loc.expand.responsavel_tecnico.email}
                            )
                          </span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Acesso rápido para Criar Estoque Manualmente */}
            {canManageLocations && (
              <Button
                type="button"
                size="sm"
                onClick={handleOpenCreateLocation}
                className="h-9 text-xs bg-white hover:bg-slate-50 text-teal-800 border border-teal-300 font-medium"
                title="Acrescentar novo estoque manualmente (veículo, técnico ou depósito)"
              >
                <Plus className="h-3.5 w-3.5 mr-1 text-teal-700" />
                Acrescentar Estoque
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {/* KPI Cards — Números Reais do Estoque */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Itens com Estoque Real</span>
              <Boxes className="h-4 w-4 text-teal-700" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">
              {kpis.itensComEntrada}
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                de {kpis.totalCatalogo} cadastrados
              </span>
            </div>
            <span className="text-[11px] text-teal-700 font-medium block mt-0.5">
              {kpis.itensComSaldoPositivo} produto(s) com saldo no local
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Valor do Estoque Local</span>
              <Tag className="h-4 w-4 text-teal-700" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-teal-800 font-mono">
              {formatCurrency(kpis.valorTotalEstoque)}
            </div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Custo dos itens presentes nesta localização
            </span>
          </CardContent>
        </Card>

        <Card
          className={`border-slate-200 shadow-sm ${kpis.abaixoMinimo > 0 ? 'bg-rose-50/40 border-rose-200' : ''}`}
        >
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Abaixo do Mínimo Local</span>
              <AlertTriangle
                className={`h-4 w-4 ${kpis.abaixoMinimo > 0 ? 'text-rose-600 animate-pulse' : 'text-slate-400'}`}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                kpis.abaixoMinimo > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {kpis.abaixoMinimo}
            </div>
            <span className="text-[11px] text-rose-600 font-medium block mt-0.5">
              {kpis.abaixoMinimo > 0
                ? 'Atenção: itens exigem reposição imediata!'
                : 'Todos os níveis dentro do esperado'}
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Movimentações no Mês</span>
              <History className="h-4 w-4 text-slate-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">{kpis.movMes}</div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Entradas, saídas e transferências
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Tab Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
            <span className="text-slate-500 text-xs font-semibold mr-2">Visualizar:</span>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'with_entry' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('with_entry')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'with_entry'
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Package className="mr-1.5 h-3.5 w-3.5" />
              Itens no Local ({filterCounts.withEntryCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'in_stock' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('in_stock')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'in_stock'
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
              Com Saldo Positivo ({filterCounts.inStockCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'zero_stock' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('zero_stock')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'zero_stock'
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
              Saldo Zerado ({filterCounts.zeroStockCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'all' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('all')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'all'
                  ? 'bg-slate-800 text-white hover:bg-slate-900'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              Todo o Catálogo ({filterCounts.allCount})
            </Button>
          </div>

          {/* Busca e Grupo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar produto por nome, código, fornecedor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
              >
                <option value="all">Todos os Grupos</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Alerta de Estoque Mínimo no Topo se houver */}
      {kpis.abaixoMinimo > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-lg p-3 text-xs text-rose-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            <span>
              Existem <strong>{kpis.abaixoMinimo} item(ns)</strong> com saldo inferior ao estoque
              mínimo estipulado para {currentLocation?.nome || 'este estoque'}. Faça a transferência
              a partir do Estoque Central.
            </span>
          </div>
          {canMoveStock && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => handleOpenTransferModal()}
              className="h-7 text-xs border-rose-300 text-rose-900 bg-white hover:bg-rose-100 shrink-0 font-medium"
            >
              <ArrowRightLeft className="h-3 w-3 mr-1 text-rose-700" /> Repor Materiais
            </Button>
          )}
        </div>
      )}

      {/* Tabela de Estoque */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Produto / Especificação</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3 text-center bg-teal-50/40 border-x border-teal-100 font-bold text-teal-900">
                    Saldo no Local (Qtd. Real)
                  </th>
                  <th className="px-4 py-3 text-center">Entradas</th>
                  <th className="px-4 py-3 text-center">Saídas</th>
                  <th className="px-4 py-3 text-center">Mínimo Local</th>
                  <th className="px-4 py-3 text-right">Custo Médio</th>
                  <th className="px-4 py-3 text-right">Valor em Estoque</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const sum = stockSummaries[p.id]
                  const hasEntry = Boolean(sum?.hasEntrada)
                  const saldo = sum?.saldo ?? 0
                  const isLow = Boolean(sum?.abaixoDoMinimo)
                  const minLocal = sum?.estoqueMinimoLocal || 0
                  const totalVal = hasEntry && saldo > 0 ? saldo * (p.custo_unitario || 0) : 0

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !hasEntry ? 'bg-slate-50/30 text-slate-500' : isLow ? 'bg-rose-50/20' : ''
                      }`}
                    >
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                        {p.codigo}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-slate-900">{p.nome}</span>
                          {isLow && (
                            <Badge className="bg-rose-100 text-rose-800 border-rose-300 text-[9px] px-1.5 py-0">
                              Abaixo do Mínimo
                            </Badge>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                          {p.fornecedor_padrao && (
                            <span>
                              Forn:{' '}
                              <strong className="text-slate-600">{p.fornecedor_padrao}</strong>
                            </span>
                          )}
                          {p.ncm && <span>NCM: {p.ncm}</span>}
                        </div>
                      </td>

                      <td className="px-4 py-3.5">
                        {p.expand?.grupo ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium text-white shadow-xs"
                            style={{ backgroundColor: p.expand.grupo.cor || '#0F766E' }}
                          >
                            {p.expand.grupo.nome}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* Saldo no Local (Qtd. Real) */}
                      <td className="px-4 py-3.5 text-center bg-teal-50/20 border-x border-teal-100">
                        {hasEntry ? (
                          <span
                            className={`inline-flex px-3 py-1 rounded-full text-xs font-bold font-mono shadow-xs ${
                              saldo <= 0
                                ? 'bg-slate-100 text-slate-600 border border-slate-300'
                                : isLow
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                            title={`Saldo: ${sum?.totalEntradas || 0} recebidos - ${sum?.totalSaidas || 0} saídas`}
                          >
                            {saldo} {p.unidade_medida || 'UN'}
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200">
                            — <span className="ml-1 text-[10px] text-slate-400">(sem entrada)</span>
                          </span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                        {hasEntry ? (
                          <span className="text-emerald-700 font-semibold">
                            +{sum?.totalEntradas || 0}
                          </span>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                        {hasEntry && (sum?.totalSaidas || 0) > 0 ? (
                          <span className="text-rose-700 font-semibold">-{sum.totalSaidas}</span>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>

                      {/* Mínimo Local */}
                      <td className="px-4 py-3.5 text-center text-slate-700 font-mono">
                        <button
                          type="button"
                          onClick={() => handleOpenMinModal(p.id)}
                          className="hover:underline flex items-center justify-center gap-1 mx-auto text-slate-600 hover:text-teal-800"
                          title="Clique para configurar o estoque mínimo deste item para a localização"
                        >
                          <span>
                            {minLocal > 0 ? `${minLocal} ${p.unidade_medida || 'UN'}` : 'Definir'}
                          </span>
                          <Sliders className="h-3 w-3 text-slate-400" />
                        </button>
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono text-slate-600">
                        {formatCurrency(p.custo_unitario)}
                      </td>

                      <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                        {hasEntry && totalVal > 0 ? formatCurrency(totalVal) : 'R$ 0,00'}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                        {canMoveStock && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenTransferModal(p.id)}
                            title="Transferir item entre Central e Carros"
                            className="h-7 text-xs border-teal-300 text-teal-800 bg-teal-50/60 hover:bg-teal-100"
                          >
                            <ArrowRightLeft className="h-3 w-3 mr-1 text-teal-700" /> Transferir
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenQuickMovement(p.id, 'saida')}
                          title="Registrar saída ou baixa"
                          className="h-7 text-xs text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                        >
                          Saída
                        </Button>
                        {canMoveStock && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleOpenDeleteItemStockModal(p)}
                            title="Excluir Item do Estoque (zerar saldo com justificativa obrigatória)"
                            className="h-7 text-xs text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2"
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-1 text-rose-600" />
                            Excluir
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}

                {!loading && filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Package className="h-8 w-8 text-slate-300" />
                        <span className="font-medium text-slate-600">
                          Nenhum produto encontrado para os filtros selecionados.
                        </span>
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ======================================================== */}
      {/* MODAL 1: ENTRADA MANUAL (PRIORIDADE ESTOQUE CENTRAL)     */}
      {/* ======================================================== */}
      <Dialog open={manualEntryOpen} onOpenChange={setManualEntryOpen}>
        <DialogContent className="max-w-lg">
          <form onSubmit={handleSaveManualEntry}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-teal-900">
                <PlusCircle className="h-5 w-5 text-teal-700" />
                Dar Entrada no Item de Estoque
              </DialogTitle>
              <CardDescription className="text-xs text-slate-500">
                Entrada prioritariamente no Estoque Central para posterior transferência aos carros.
              </CardDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              {/* Localização de Destino da Entrada */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Localização que receberá a mercadoria *
                </Label>
                <Select
                  value={manualEntryForm.localizacaoDestinoId}
                  onValueChange={(val) =>
                    setManualEntryForm({ ...manualEntryForm, localizacaoDestinoId: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o local..." />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.tipo === 'central' ? '🏢 [Principal] ' : '🚗 '}
                        {loc.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Seleção do Produto */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Produto do Catálogo *
                </Label>
                <Select
                  value={manualEntryForm.produtoId}
                  onValueChange={(val) => {
                    const sel = products.find((p) => p.id === val)
                    setManualEntryForm((prev) => ({
                      ...prev,
                      produtoId: val,
                      custoUnitario:
                        sel?.custo_unitario && prev.custoUnitario === ''
                          ? sel.custo_unitario
                          : prev.custoUnitario,
                      fornecedor: prev.fornecedor || sel?.fornecedor_padrao || '',
                    }))
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o item..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <span className="font-mono font-semibold mr-1.5 text-teal-800">
                          {p.codigo}
                        </span>
                        {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Quantidade e Motivo */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Quantidade a Ingressar *
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={manualEntryForm.quantidade}
                    onChange={(e) =>
                      setManualEntryForm({
                        ...manualEntryForm,
                        quantidade: parseInt(e.target.value) || 0,
                      })
                    }
                    required
                    className="h-9 text-xs font-bold font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Motivo da Entrada *
                  </Label>
                  <Select
                    value={manualEntryForm.motivo}
                    onValueChange={(val: any) =>
                      setManualEntryForm({ ...manualEntryForm, motivo: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="compra">Compra / Fornecedor</SelectItem>
                      <SelectItem value="ajuste">Ajuste de Saldo / Inventário</SelectItem>
                      <SelectItem value="producao">Produção Própria / Montagem</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Custo Unitário e Data */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Custo Unitário (R$)
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={manualEntryForm.custoUnitario}
                    onChange={(e) =>
                      setManualEntryForm({
                        ...manualEntryForm,
                        custoUnitario: e.target.value === '' ? '' : parseFloat(e.target.value),
                      })
                    }
                    placeholder="Ex: 45.90"
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Data de Entrada *</Label>
                  <Input
                    type="date"
                    value={manualEntryForm.data}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, data: e.target.value })
                    }
                    required
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* NF e Fornecedor */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Número da NF-e / Recibo
                  </Label>
                  <Input
                    value={manualEntryForm.numeroNota}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, numeroNota: e.target.value })
                    }
                    placeholder="Ex: 94551"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Fornecedor</Label>
                  <Input
                    value={manualEntryForm.fornecedor}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, fornecedor: e.target.value })
                    }
                    placeholder="Ex: Distribuidora SP"
                    className="h-9 text-xs"
                  />
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualEntryOpen(false)}
                disabled={manualEntrySubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={manualEntrySubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {manualEntrySubmitting ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Salvando...
                  </>
                ) : (
                  <>
                    <ArrowDownLeft className="mr-1.5 h-4 w-4" /> Confirmar Entrada
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: TRANSFERÊNCIA MANUAL (REGRA 3)                  */}
      {/* ======================================================== */}
      <Dialog open={transferModalOpen} onOpenChange={setTransferModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleExecuteTransfer}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-teal-900">
                <ArrowRightLeft className="h-5 w-5 text-teal-700" />
                Transferência entre Estoques
              </DialogTitle>
              <CardDescription className="text-xs text-slate-500">
                Movimentação permitida para gestores, coordenadores e supervisores.
              </CardDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              {/* Produto */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Produto *</Label>
                <Select
                  value={transferForm.produtoId}
                  onValueChange={(val) => setTransferForm({ ...transferForm, produtoId: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o produto..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.codigo} - {p.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Origem e Destino */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Origem *</Label>
                  <Select
                    value={transferForm.origemId}
                    onValueChange={(val) => setTransferForm({ ...transferForm, origemId: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="De..." />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.tipo === 'central' ? '🏢 ' : '🚗 '}
                          {loc.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Destino *</Label>
                  <Select
                    value={transferForm.destinoId}
                    onValueChange={(val) => setTransferForm({ ...transferForm, destinoId: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Para..." />
                    </SelectTrigger>
                    <SelectContent>
                      {locations.map((loc) => (
                        <SelectItem key={loc.id} value={loc.id}>
                          {loc.tipo === 'central' ? '🏢 ' : '🚗 '}
                          {loc.nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Quantidade */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Quantidade a Transferir *
                </Label>
                <Input
                  type="number"
                  min="1"
                  step="1"
                  value={transferForm.quantidade}
                  onChange={(e) =>
                    setTransferForm({
                      ...transferForm,
                      quantidade: parseInt(e.target.value) || 1,
                    })
                  }
                  required
                  className="h-9 text-xs font-mono font-bold"
                />
              </div>

              {/* Observações */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Observações</Label>
                <Textarea
                  value={transferForm.observacoes}
                  onChange={(e) =>
                    setTransferForm({ ...transferForm, observacoes: e.target.value })
                  }
                  placeholder="Motivo da transferência, OS de referência..."
                  className="text-xs min-h-[55px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setTransferModalOpen(false)}
                disabled={transferSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={transferSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {transferSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" /> Transferir Agora
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 3: DEFINIR ESTOQUE MÍNIMO LOCAL                    */}
      {/* ======================================================== */}
      <Dialog open={minModalOpen} onOpenChange={setMinModalOpen}>
        <DialogContent className="max-w-sm">
          <form onSubmit={handleSaveMinModal}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-slate-900 text-sm">
                <Sliders className="h-4 w-4 text-teal-700" />
                Configurar Estoque Mínimo no Local
              </DialogTitle>
              <CardDescription className="text-xs text-slate-500">
                Alerta de reposição quando o saldo deste carro/local ficar abaixo deste valor.
              </CardDescription>
            </DialogHeader>

            <div className="space-y-3 py-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Localização</Label>
                <Select
                  value={minForm.locationId}
                  onValueChange={(val) => setMinForm({ ...minForm, locationId: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {locations.map((loc) => (
                      <SelectItem key={loc.id} value={loc.id}>
                        {loc.nome}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Quantidade Mínima Requerida
                </Label>
                <Input
                  type="number"
                  min="0"
                  step="1"
                  value={minForm.minimo}
                  onChange={(e) =>
                    setMinForm({ ...minForm, minimo: parseInt(e.target.value) || 0 })
                  }
                  required
                  className="h-9 text-xs font-mono font-bold"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMinModalOpen(false)}
                disabled={minSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={minSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {minSubmitting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Salvar Mínimo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 4: SOLICITAÇÕES DE MATERIAIS (REGRA 4)              */}
      {/* ======================================================== */}
      <Dialog open={requestsModalOpen} onOpenChange={setRequestsModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <FileCheck2 className="h-5 w-5 text-amber-600" />
              Solicitações de Materiais de Ordens de Serviço
            </DialogTitle>
            <CardDescription className="text-xs text-slate-500">
              Geradas automaticamente quando propostas entram "Em Andamento". Atenda via
              transferência do Estoque Central para o carro do técnico.
            </CardDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {materialRequests.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">
                Nenhuma solicitação de material registrada.
              </p>
            ) : (
              materialRequests.map((req) => {
                const isPending = req.status === 'Pendente'
                const isFulfilling = fulfillingRequestId === req.id
                const itemsList = req.itens_solicitados || []

                return (
                  <Card key={req.id} className="border-slate-200">
                    <CardContent className="p-3.5 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs text-slate-900">
                            {req.numero || req.id}
                          </span>
                          <Badge
                            className={`text-[10px] ${
                              isPending
                                ? 'bg-amber-100 text-amber-800 border-amber-300'
                                : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                            }`}
                          >
                            {req.status}
                          </Badge>
                        </div>
                        <span className="text-[11px] text-slate-400 font-mono">
                          {formatDate(req.created)}
                        </span>
                      </div>

                      <div className="text-xs text-slate-600 grid grid-cols-2 gap-2">
                        {req.expand?.ordem_servico && (
                          <span>
                            OS:{' '}
                            <strong className="text-slate-800">
                              {req.expand.ordem_servico.numero}
                            </strong>
                          </span>
                        )}
                        {req.expand?.proposta && (
                          <span>
                            Proposta:{' '}
                            <strong className="text-slate-800">{req.expand.proposta.numero}</strong>
                          </span>
                        )}
                        {req.expand?.tecnico && (
                          <span>
                            Técnico:{' '}
                            <strong className="text-slate-800">
                              {req.expand.tecnico.name || req.expand.tecnico.email}
                            </strong>
                          </span>
                        )}
                        {req.expand?.localizacao_destino && (
                          <span>
                            Destino:{' '}
                            <strong className="text-teal-800">
                              {req.expand.localizacao_destino.nome}
                            </strong>
                          </span>
                        )}
                      </div>

                      {/* Itens solicitados */}
                      <div className="bg-slate-50 p-2.5 rounded border border-slate-200 text-xs">
                        <span className="font-semibold text-slate-700 block mb-1">
                          Materiais Requeridos:
                        </span>
                        <ul className="divide-y divide-slate-200/60 text-[11px]">
                          {itemsList.map((it, idx) => (
                            <li key={idx} className="py-1 flex items-center justify-between">
                              <span>
                                {it.nome} ({it.unidade || 'UN'})
                              </span>
                              <span className="font-mono font-bold text-slate-800">
                                {it.quantidade} un
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Botão de Atender */}
                      {canMoveStock && (
                        <div className="flex justify-end pt-1">
                          <BotaoAcao
                            estado={isPending ? 'disponivel' : 'executada'}
                            labelDisponivel="Atender com Transferência do Central"
                            labelExecutada="Atendido ✓"
                            iconDisponivel={<Check className="h-3 w-3 mr-1" />}
                            variantDisponivel="default"
                            className="h-7 text-xs bg-emerald-700 hover:bg-emerald-800 text-white"
                            onClick={() => handleFulfillRequest(req.id)}
                            loading={isFulfilling}
                          />
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )
              })
            )}
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setRequestsModalOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL 6: Entregas ao Técnico e Termos de Recebimento (v0.0.93) */}
      <Dialog open={deliveriesModalOpen} onOpenChange={setDeliveriesModalOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <DialogTitle className="flex items-center gap-2 text-slate-900">
                <PackageCheck className="h-5 w-5 text-teal-700" />
                Entregas de Materiais, Ferramentas e EPIs aos Técnicos
              </DialogTitle>
              <Badge variant="outline" className="text-xs bg-teal-50 border-teal-300 text-teal-900">
                {deliveries.length} registros
              </Badge>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Qualquer entrega via sistema deve ser confirmada item a item pelo técnico responsável
              para emissão do Termo de Recebimento oficial.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {deliveries.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs border border-dashed rounded-lg bg-slate-50">
                Nenhuma entrega registrada até o momento.
              </div>
            ) : (
              deliveries.map((deliv) => {
                const totalItens = (deliv.itens || []).length
                const confirmados = (deliv.itens || []).filter((i) => i.confirmado).length
                const divergencias = (deliv.itens || []).filter((i) => i.divergencia).length
                const isMyDelivery = user?.id === deliv.tecnico

                return (
                  <Card
                    key={deliv.id}
                    className={`border transition-all ${
                      deliv.status === 'pendente'
                        ? isMyDelivery
                          ? 'border-teal-400 bg-teal-50/20 shadow-xs'
                          : 'border-amber-200 bg-amber-50/10'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <CardContent className="p-3.5 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-slate-900 text-xs">
                            {deliv.numero || deliv.id}
                          </span>
                          <Badge
                            className={`text-[10px] ${
                              deliv.status === 'confirmado_total'
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                : deliv.status === 'confirmado_parcial'
                                  ? 'bg-amber-100 text-amber-800 border-amber-300'
                                  : deliv.status === 'negado'
                                    ? 'bg-rose-100 text-rose-800 border-rose-300'
                                    : deliv.status === 'cancelado'
                                      ? 'bg-slate-200 text-slate-700 border-slate-300'
                                      : 'bg-blue-100 text-blue-800 border-blue-300'
                            }`}
                          >
                            {deliv.status === 'confirmado_total'
                              ? 'Confirmado Total'
                              : deliv.status === 'confirmado_parcial'
                                ? 'Confirmado c/ Divergência'
                                : deliv.status === 'negado'
                                  ? 'Negado pelo Técnico'
                                  : deliv.status === 'cancelado'
                                    ? 'Cancelado'
                                    : 'Pendente de Conferência'}
                          </Badge>
                          {deliv.tipo_origem === 'proposta_os' && (
                            <Badge
                              variant="outline"
                              className="text-[10px] text-teal-700 border-teal-300"
                            >
                              OS de Instalação
                            </Badge>
                          )}
                        </div>

                        <span className="text-[11px] text-slate-400 font-mono">
                          {formatDate(deliv.data_envio || deliv.created)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-xs text-slate-600">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Técnico Responsável:
                          </span>
                          <span className="font-semibold text-slate-800">
                            {deliv.expand?.tecnico?.name || deliv.expand?.tecnico?.email}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Destino (Carro):
                          </span>
                          <span className="font-medium text-teal-800">
                            {deliv.expand?.localizacao_destino?.nome || 'Carro do Técnico'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Vínculo:
                          </span>
                          <span>
                            {deliv.expand?.ordem_servico
                              ? `OS ${deliv.expand.ordem_servico.numero}`
                              : 'Transferência Direta'}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] uppercase font-bold text-slate-400 block">
                            Conferência:
                          </span>
                          <span className="font-mono font-medium">
                            {confirmados} de {totalItens} itens
                            {divergencias > 0 ? ` (${divergencias} divergência)` : ''}
                          </span>
                        </div>
                      </div>

                      {/* Mini resumo de itens */}
                      <div className="bg-slate-50 p-2 rounded text-[11px] text-slate-700 flex flex-wrap gap-2 items-center">
                        <span className="font-semibold text-slate-500">Itens:</span>
                        {(deliv.itens || []).map((it, idx) => (
                          <span
                            key={idx}
                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] ${
                              it.confirmado
                                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {it.nome} ({it.quantidade_enviada} un)
                            {it.confirmado ? '✓' : '…'}
                          </span>
                        ))}
                      </div>

                      {/* Ações da Entrega */}
                      <div className="flex items-center justify-end gap-2 pt-1">
                        {/* Botão de Excluir Transferência: Visível apenas enquanto pendente e para quem pode mover estoque/gestores */}
                        {canMoveStock &&
                          deliv.status === 'pendente' &&
                          !(deliv.itens || []).some((i) => i.confirmado) && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setDeliveryToDelete(deliv)}
                              className="h-7 text-xs border-rose-200 text-rose-700 bg-rose-50/60 hover:bg-rose-100 hover:border-rose-300"
                              title="Excluir transferência pendente"
                            >
                              <Trash2 className="mr-1.5 h-3 w-3 text-rose-600" />
                              Excluir Transferência
                            </Button>
                          )}

                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setSelectedDeliveryReceipt(deliv)
                            setReceiptDialogOpen(true)
                          }}
                          className="h-7 text-xs border-slate-300 text-slate-700 hover:bg-slate-100"
                        >
                          <Printer className="mr-1.5 h-3 w-3 text-slate-500" />
                          Termo de Recebimento
                        </Button>

                        {(isMyDelivery || canMoveStock) && (
                          <Button
                            size="sm"
                            onClick={() => {
                              setSelectedDeliveryToConfirm(deliv)
                              setConfirmDeliveryDialogOpen(true)
                            }}
                            className={`h-7 text-xs ${
                              deliv.status === 'pendente'
                                ? 'bg-teal-700 hover:bg-teal-800 text-white font-medium'
                                : 'border border-slate-300 bg-white hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <PackageCheck className="mr-1.5 h-3.5 w-3.5" />
                            {deliv.status === 'pendente'
                              ? 'Conferir e Receber Itens'
                              : 'Ver Conferência'}
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )
              })
            )}
          </div>

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setDeliveriesModalOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL DE CONFERÊNCIA ITEM A ITEM PELO TÉCNICO (v0.0.93) */}
      <TechnicianDeliveryConfirmationDialog
        open={confirmDeliveryDialogOpen}
        onOpenChange={setConfirmDeliveryDialogOpen}
        delivery={selectedDeliveryToConfirm}
        onSuccess={() => {
          loadData()
        }}
        onOpenReceipt={(deliv) => {
          setSelectedDeliveryReceipt(deliv)
          setReceiptDialogOpen(true)
        }}
      />

      {/* DOCUMENTO IMPRIMÍVEL DO TERMO DE RECEBIMENTO (v0.0.93) */}
      <StockDeliveryReceiptDialog
        open={receiptDialogOpen}
        onOpenChange={setReceiptDialogOpen}
        delivery={selectedDeliveryReceipt}
      />

      {/* DIÁLOGO DE CONFIRMAÇÃO: EXCLUIR TRANSFERÊNCIA PENDENTE */}
      <Dialog open={!!deliveryToDelete} onOpenChange={(open) => !open && setDeliveryToDelete(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2 text-rose-700">
              <AlertTriangle className="h-5 w-5 text-rose-600" />
              <DialogTitle className="text-slate-900">Excluir Transferência Pendente</DialogTitle>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Esta ação não pode ser desfeita.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 space-y-2 text-xs text-slate-700">
            <p>
              Tem certeza de que deseja excluir a transferência{' '}
              <strong className="font-mono text-slate-900 font-bold">
                {deliveryToDelete?.numero || deliveryToDelete?.id}
              </strong>
              ?
            </p>
            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded text-[11px] space-y-1">
              <div>
                Origem:{' '}
                <strong>
                  {deliveryToDelete?.expand?.localizacao_origem?.nome || 'Estoque Central'}
                </strong>
              </div>
              <div>
                Destino:{' '}
                <strong>
                  {deliveryToDelete?.expand?.localizacao_destino?.nome || 'Carro do Técnico'}
                </strong>
              </div>
              <div>
                Técnico:{' '}
                <strong>
                  {deliveryToDelete?.expand?.tecnico?.name ||
                    deliveryToDelete?.expand?.tecnico?.email ||
                    'Não informado'}
                </strong>
              </div>
              <div className="text-slate-500">
                Itens: {(deliveryToDelete?.itens || []).map((i) => i.nome).join(', ')}
              </div>
            </div>
            <p className="text-[11px] text-slate-500">
              Como esta transferência ainda está pendente e não foi confirmada pelo técnico, o
              registro será cancelado/removido sem impactar o saldo final das localizações.
            </p>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeliveryToDelete(null)}
              disabled={deletingDelivery}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleDeletePendingDelivery}
              disabled={deletingDelivery}
              className="text-xs bg-rose-700 hover:bg-rose-800 text-white font-semibold"
            >
              {deletingDelivery ? (
                <>
                  <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> Excluindo...
                </>
              ) : (
                'Sim, Excluir Transferência'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: GERENCIAMENTO DE LOCALIZAÇÕES DE ESTOQUE (v0.0.96) */}
      {/* Requisito: Gestão 100% manual (criar, renomear, excluir) */}
      {/* ======================================================== */}
      <Dialog open={manageLocationsOpen} onOpenChange={setManageLocationsOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Boxes className="h-5 w-5 text-teal-700" />
                <DialogTitle className="text-base text-slate-900">
                  Gestão Manual de Localizações de Estoque
                </DialogTitle>
              </div>
              <Button
                size="sm"
                onClick={handleOpenCreateLocation}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Acrescentar Estoque
              </Button>
            </div>
            <DialogDescription className="text-xs text-slate-500">
              Controle total sobre o estoque da sua empresa: crie estoques fixos para veículos,
              estoques sob responsabilidade de técnicos ou depósitos. A atribuição é 100% manual.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="rounded-md border border-slate-200 overflow-hidden">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                  <tr>
                    <th className="px-3.5 py-2.5">Tipo</th>
                    <th className="px-3.5 py-2.5">Nome da Localização</th>
                    <th className="px-3.5 py-2.5">Responsável / Atribuição</th>
                    <th className="px-3.5 py-2.5">Identificação / Placa</th>
                    <th className="px-3.5 py-2.5 text-center">Movimentações</th>
                    <th className="px-3.5 py-2.5 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {locations.map((loc) => {
                    const movCount = movements.filter(
                      (m) => m.localizacao_origem === loc.id || m.localizacao_destino === loc.id,
                    ).length
                    const isCentral = loc.tipo === 'central'

                    return (
                      <tr key={loc.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-3.5 py-2.5 whitespace-nowrap">
                          {loc.tipo === 'central' && (
                            <Badge className="bg-blue-100 text-blue-900 border-blue-200 flex items-center gap-1 w-fit">
                              <Building2 className="h-3 w-3" /> Central
                            </Badge>
                          )}
                          {loc.tipo === 'veiculo' && (
                            <Badge className="bg-emerald-100 text-emerald-900 border-emerald-200 flex items-center gap-1 w-fit">
                              <Truck className="h-3 w-3" /> Veículo
                            </Badge>
                          )}
                          {loc.tipo === 'tecnico' && (
                            <Badge className="bg-purple-100 text-purple-900 border-purple-200 flex items-center gap-1 w-fit">
                              <User className="h-3 w-3" /> Técnico
                            </Badge>
                          )}
                          {(loc.tipo === 'deposito' || loc.tipo === 'outro') && (
                            <Badge className="bg-slate-100 text-slate-700 border-slate-200 flex items-center gap-1 w-fit">
                              <Boxes className="h-3 w-3" /> Depósito
                            </Badge>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 font-semibold text-slate-900">
                          <div>
                            {loc.nome}
                            {loc.descricao && (
                              <p className="text-[10px] text-slate-400 font-normal">
                                {loc.descricao}
                              </p>
                            )}
                          </div>
                        </td>

                        <td className="px-3.5 py-2.5 text-slate-700">
                          {loc.expand?.responsavel_tecnico ? (
                            <div className="flex items-center gap-1.5 font-medium">
                              <User className="h-3 w-3 text-slate-400" />
                              <span>
                                {loc.expand.responsavel_tecnico.name ||
                                  loc.expand.responsavel_tecnico.email}
                              </span>
                            </div>
                          ) : isCentral ? (
                            <span className="text-slate-400 italic">Matriz Principal</span>
                          ) : (
                            <span className="text-slate-400 italic">Não atribuído</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 text-slate-700 font-mono">
                          {loc.veiculo_placa ? (
                            <span>
                              {loc.veiculo_placa}
                              {loc.veiculo_modelo ? ` (${loc.veiculo_modelo})` : ''}
                            </span>
                          ) : (
                            <span className="text-slate-300">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 text-center font-mono text-slate-600">
                          {movCount > 0 ? (
                            <Badge variant="outline" className="text-[10px] bg-slate-50 font-mono">
                              {movCount} reg.
                            </Badge>
                          ) : (
                            <span className="text-slate-400">Nenhum</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                          {isCentral ? (
                            <span className="text-[10px] text-slate-400 italic">Fixo</span>
                          ) : (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenEditLocation(loc)}
                                className="h-7 w-7 p-0 text-slate-600 hover:text-teal-800 hover:bg-slate-100"
                                title="Editar nome, tipo e atribuição"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => handleCheckDeleteLocation(loc)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                                title="Excluir localização"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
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

          <DialogFooter>
            <Button size="sm" variant="outline" onClick={() => setManageLocationsOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* FORMULÁRIO: CRIAR OU EDITAR LOCALIZAÇÃO (100% MANUAL)   */}
      {/* ======================================================== */}
      <Dialog open={locationFormOpen} onOpenChange={setLocationFormOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveLocation}>
            <DialogHeader>
              <DialogTitle className="text-slate-900 flex items-center gap-2">
                <Boxes className="h-5 w-5 text-teal-700" />
                {editingLocation ? 'Editar Localização de Estoque' : 'Acrescentar Novo Estoque'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Defina o nome da localização, o tipo (veículo, técnico ou depósito) e a atribuição
                manual.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              {/* Nome */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome da Localização *
                </Label>
                <Input
                  value={locationFormData.nome}
                  onChange={(e) =>
                    setLocationFormData({ ...locationFormData, nome: e.target.value })
                  }
                  placeholder="Ex: Veículo Sandero Placa ABC1234, Estoque Mala do Rafael..."
                  required
                  className="h-9 text-xs"
                />
              </div>

              {/* Tipo */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Estoque *</Label>
                <Select
                  value={locationFormData.tipo}
                  onValueChange={(val: any) =>
                    setLocationFormData({ ...locationFormData, tipo: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="veiculo">
                      🚗 Veículo (Equipamentos fixos no carro)
                    </SelectItem>
                    <SelectItem value="tecnico">
                      👤 Técnico (Materiais sob responsabilidade pessoal)
                    </SelectItem>
                    <SelectItem value="deposito">🏢 Depósito Secundário / Galpão</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-[11px] text-slate-400">
                  {locationFormData.tipo === 'veiculo'
                    ? 'Estoque fixado no carro para ferramentas, equipamentos e peças permanentes.'
                    : locationFormData.tipo === 'tecnico'
                      ? 'Materiais e insumos sob responsabilidade direta de um técnico.'
                      : 'Estoque físico em depósito ou almoxarifado separado.'}
                </p>
              </div>

              {/* Atribuição: Usuário Responsável */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold text-slate-700">
                    {locationFormData.tipo === 'tecnico'
                      ? 'Técnico Responsável *'
                      : 'Responsável (Opcional)'}
                  </Label>
                  {locationFormData.responsavel_tecnico && (
                    <button
                      type="button"
                      onClick={() =>
                        setLocationFormData({ ...locationFormData, responsavel_tecnico: '' })
                      }
                      className="text-[10px] text-slate-400 hover:text-rose-600 underline"
                    >
                      Limpar atribuição
                    </button>
                  )}
                </div>
                <Select
                  value={locationFormData.responsavel_tecnico || 'none'}
                  onValueChange={(val) =>
                    setLocationFormData({
                      ...locationFormData,
                      responsavel_tecnico: val === 'none' ? '' : val,
                    })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o usuário responsável..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nenhum responsável atribuído</SelectItem>
                    {allUsersList.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name} ({u.email})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Se Veículo: Placa e Modelo */}
              {locationFormData.tipo === 'veiculo' && (
                <div className="grid grid-cols-2 gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Placa do Veículo
                    </Label>
                    <Input
                      value={locationFormData.veiculo_placa}
                      onChange={(e) =>
                        setLocationFormData({
                          ...locationFormData,
                          veiculo_placa: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="Ex: ABC1234"
                      className="h-8 text-xs font-mono uppercase"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-slate-700">
                      Modelo / Identificação
                    </Label>
                    <Input
                      value={locationFormData.veiculo_modelo}
                      onChange={(e) =>
                        setLocationFormData({
                          ...locationFormData,
                          veiculo_modelo: e.target.value,
                        })
                      }
                      placeholder="Ex: Sandero Vermelho"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              {/* Descrição */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações / Descrição
                </Label>
                <Textarea
                  value={locationFormData.descricao}
                  onChange={(e) =>
                    setLocationFormData({ ...locationFormData, descricao: e.target.value })
                  }
                  placeholder="Informações adicionais sobre este estoque..."
                  rows={2}
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setLocationFormOpen(false)}
                disabled={locationSubmitting}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={locationSubmitting}
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-medium"
              >
                {locationSubmitting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Check className="mr-1.5 h-3.5 w-3.5" />
                    {editingLocation ? 'Salvar Alterações' : 'Criar Estoque'}
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* DIÁLOGO: CONFIRMAÇÃO DE EXCLUSÃO DE LOCALIZAÇÃO          */}
      {/* ======================================================== */}
      <Dialog
        open={Boolean(locationToDelete)}
        onOpenChange={(open) => !open && setLocationToDelete(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-slate-900 flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-rose-600" />
              Excluir Localização de Estoque
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              {locationToDelete?.nome}
            </DialogDescription>
          </DialogHeader>

          <div className="py-2 text-xs text-slate-700 space-y-3">
            {deleteLocationHasMovements ? (
              <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 space-y-2 text-amber-900">
                <div className="flex items-center gap-2 font-bold text-amber-950">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  Esta localização possui {deleteLocationMovementsCount} movimentação(ões)
                  registrada(s)!
                </div>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  Para manter a integridade contábil do histórico, você pode transferir
                  automaticamente o vínculo dessas movimentações para o{' '}
                  <strong>Estoque Central</strong> antes de excluir.
                </p>
              </div>
            ) : (
              <p>
                Esta localização não possui movimentações vinculadas e pode ser removida com
                segurança. Deseja confirmar a exclusão de{' '}
                <strong>"{locationToDelete?.nome}"</strong>?
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLocationToDelete(null)}
              disabled={deletingLocation || transferringBeforeDelete}
              className="text-xs"
            >
              Cancelar
            </Button>

            {deleteLocationHasMovements ? (
              <Button
                type="button"
                size="sm"
                onClick={handleTransferAndDeactivateLocation}
                disabled={transferringBeforeDelete}
                className="text-xs bg-amber-600 hover:bg-amber-700 text-white font-medium"
              >
                {transferringBeforeDelete ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Transferindo e Excluindo...
                  </>
                ) : (
                  <>
                    <ArrowRightLeft className="mr-1.5 h-3.5 w-3.5" />
                    Transferir Movimentos para Central e Excluir
                  </>
                )}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                onClick={handleDeleteLocationDirectly}
                disabled={deletingLocation}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-medium"
              >
                {deletingLocation ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Excluindo...
                  </>
                ) : (
                  <>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Confirmar Exclusão
                  </>
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL: EXCLUIR ITEM DO ESTOQUE (ZERAR SALDO C/ AUDITORIA) */}
      {/* ======================================================== */}
      <Dialog
        open={Boolean(itemToDeleteStock)}
        onOpenChange={(open) => {
          if (!open) {
            setItemToDeleteStock(null)
            setDeleteStockJustification('')
          }
        }}
      >
        <DialogContent className="max-w-md">
          <form onSubmit={handleConfirmDeleteItemStock}>
            <DialogHeader>
              <DialogTitle className="text-rose-900 flex items-center gap-2">
                <Trash2 className="h-5 w-5 text-rose-600" />
                Excluir Item do Estoque
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Esta ação zera imediatamente o saldo real do item através de um movimento de saída
                compensatório com auditoria obrigatória.
              </DialogDescription>
            </DialogHeader>

            {itemToDeleteStock && (
              <div className="space-y-4 py-3 text-xs">
                {/* Resumo do Item e Localização */}
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[11px] font-mono font-bold text-teal-800 mr-1.5">
                        {itemToDeleteStock.codigo}
                      </span>
                      <strong className="text-slate-900 text-sm block">
                        {itemToDeleteStock.nome}
                      </strong>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200/80 grid grid-cols-2 gap-2 text-[11px]">
                    <div>
                      <span className="text-slate-500 block">Localização do Zeramento:</span>
                      <strong className="text-slate-800">
                        {currentLocation
                          ? currentLocation.nome
                          : 'Todas as Localizações (Consolidado)'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block">Saldo Atual a Zerar:</span>
                      <strong className="text-rose-700 font-mono text-sm">
                        {stockSummaries[itemToDeleteStock.id]?.saldo ?? 0}{' '}
                        {itemToDeleteStock.unidade_medida || 'UN'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Justificativa Obrigatória */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label
                      htmlFor="justificativa-exclusao"
                      className="text-xs font-semibold text-slate-700"
                    >
                      Justificativa Obrigatória *
                    </Label>
                    <span className="text-[10px] text-slate-400">Não pode ficar em branco</span>
                  </div>
                  <Textarea
                    id="justificativa-exclusao"
                    value={deleteStockJustification}
                    onChange={(e) => setDeleteStockJustification(e.target.value)}
                    placeholder="Ex: Item danificado sem conserto, obsolescência técnica, correção de inventário físico..."
                    rows={3}
                    required
                    className="text-xs"
                    autoFocus
                  />
                  <p className="text-[11px] text-slate-500">
                    A justificativa será gravada permanentemente no histórico de movimentações com
                    seu nome ({user?.name || user?.email || 'usuário'}) e data/hora.
                  </p>
                </div>
              </div>
            )}

            <DialogFooter className="gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setItemToDeleteStock(null)
                  setDeleteStockJustification('')
                }}
                disabled={deleteStockSubmitting}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={deleteStockSubmitting || !deleteStockJustification.trim()}
                className="text-xs bg-rose-600 hover:bg-rose-700 text-white font-medium"
              >
                {deleteStockSubmitting ? (
                  <>
                    <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                    Zerando Saldo...
                  </>
                ) : (
                  <>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                    Confirmar Exclusão do Estoque
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
