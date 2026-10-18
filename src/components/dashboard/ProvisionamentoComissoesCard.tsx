import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Coins,
  ChevronDown,
  ChevronUp,
  UserCheck,
  AlertCircle,
  Info,
  Calendar,
  Layers,
  CheckCircle2,
  XCircle,
  Clock,
  DollarSign,
  Filter,
  Loader2,
} from 'lucide-react'
import { formatCurrency } from '@/lib/formatters'
import {
  CommissionPolicyModel,
  ProposalModel,
  CustomerModel,
  UserModel,
  EmployeeModel,
  CommissionStatusControlModel,
  CommissionStatusType,
} from '@/types/erp'
import {
  getActiveCommissionPolicy,
  DEFAULT_COMMISSION_RULES,
  resolveUserCommissionProfile,
  UserCommissionProfile,
} from '@/services/commissionPolicyService'
import { getCommissionStatusList, updateCommissionStatus } from '@/services/commissionStatusService'
import { useToast } from '@/hooks/use-toast'

export interface ProvisionamentoComissoesCardProps {
  currentUser: any
  isAdminOrGestor?: boolean
  ano?: number
  mes?: number | string // '1'..'12' ou 'all'
  proposals?: ProposalModel[]
  customers?: CustomerModel[]
  employees?: EmployeeModel[]
  users?: UserModel[]
  allowStatusActions?: boolean // Se true, exibe ações APROVAR, REPROVAR, PROGRAMAR, PAGAR (Admin/Administrativo)
  onRefresh?: () => void
}

export interface VendedorComissaoCalculada {
  userId: string
  nome: string
  cargo: string
  perfil: UserCommissionProfile
  totalVendasMes: number
  totalNovosClientes: number
  totalBaseCarteira: number
  qtdPropostas: number
  aliquotaNovoClienteBase: number
  aliquotaBaseCarteira: number
  aliquotaEfetivaNovoCliente: number
  aliquotaEfetivaBaseCarteira: number
  descontoMedioPercentual: number
  penalidadeDescontoTotal: number
  comissaoNovosClientes: number
  comissaoBaseCarteira: number
  overrideEquipe?: number
  comissaoTotal: number
  detalhesPropostas: Array<{
    id: string
    numero: string
    clienteNome: string
    isNovoCliente: boolean
    valor: number
    descontoPercentual: number
    aliquotaAplicada: number
    comissaoCalculada: number
    chaveRegistro: string
    statusControl?: CommissionStatusControlModel
  }>
}

export const ProvisionamentoComissoesCard: React.FC<ProvisionamentoComissoesCardProps> = ({
  currentUser,
  isAdminOrGestor,
  ano,
  mes,
  proposals: initialProposals,
  customers: initialCustomers,
  employees: initialEmployees,
  users: initialUsers,
  allowStatusActions = false,
  onRefresh,
}) => {
  const { toast } = useToast()
  const [policy, setPolicy] = useState<CommissionPolicyModel | null>(null)
  const [proposals, setProposals] = useState<ProposalModel[]>(initialProposals || [])
  const [customers, setCustomers] = useState<CustomerModel[]>(initialCustomers || [])
  const [employees, setEmployees] = useState<EmployeeModel[]>(initialEmployees || [])
  const [users, setUsers] = useState<UserModel[]>(initialUsers || [])
  const [statusControlList, setStatusControlList] = useState<CommissionStatusControlModel[]>([])
  const [loading, setLoading] = useState<boolean>(!initialProposals)
  const [expandedUsers, setExpandedUsers] = useState<Record<string, boolean>>({})

  // Filtros internos: Seletor de Mês e Filtro por Vendedor
  const defaultAno = ano || new Date().getFullYear()
  const defaultMes = mes && mes !== 'all' ? String(mes) : String(new Date().getMonth() + 1)
  const [selectedAno, setSelectedAno] = useState<number>(defaultAno)
  const [selectedMes, setSelectedMes] = useState<string>(defaultMes)
  const [vendedorFilter, setVendedorFilter] = useState<string>('todos')

  // Modal para Programar / Pagar
  const [actionModal, setActionModal] = useState<{
    open: boolean
    type: 'PROGRAMADA' | 'PAGA' | 'APROVADA' | 'REPROVADA'
    chaveRegistro: string
    vendedorId: string
    vendedorNome: string
    propostaId: string
    propostaNumero: string
    clienteNome: string
    valorComissao: number
    data?: string
    observacoes?: string
  } | null>(null)
  const [submittingAction, setSubmittingAction] = useState<boolean>(false)

  // Meses para navegação
  const monthOptions = [
    { value: '1', label: 'Janeiro' },
    { value: '2', label: 'Fevereiro' },
    { value: '3', label: 'Março' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Maio' },
    { value: '6', label: 'Junho' },
    { value: '7', label: 'Julho' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ]

  const currentMonthNum = selectedMes === 'all' ? new Date().getMonth() + 1 : Number(selectedMes)
  const currentMonthName =
    monthOptions.find((m) => m.value === selectedMes)?.label || 'Todos os Meses'
  const mesAnoFormatted = `${selectedAno}-${String(currentMonthNum).padStart(2, '0')}`

  // Carregar dados
  const fetchData = async () => {
    try {
      setLoading(true)
      const [pol, statusList] = await Promise.all([
        getActiveCommissionPolicy(),
        getCommissionStatusList(mesAnoFormatted),
      ])
      setPolicy(pol)
      setStatusControlList(statusList)

      if (!initialProposals || !initialCustomers || !initialEmployees || !initialUsers) {
        const [pRes, cRes, eRes, uRes] = await Promise.all([
          initialProposals
            ? Promise.resolve(initialProposals)
            : pb.collection('proposals').getFullList<ProposalModel>({
                sort: '-created',
                expand: 'cliente,vendedor',
              }),
          initialCustomers
            ? Promise.resolve(initialCustomers)
            : pb.collection('customers').getFullList<CustomerModel>({
                sort: 'nome_fantasia',
                expand: 'vendedor_responsavel',
              }),
          initialEmployees
            ? Promise.resolve(initialEmployees)
            : pb.collection('employees').getFullList<EmployeeModel>({
                sort: 'nome',
                expand: 'user',
              }),
          initialUsers
            ? Promise.resolve(initialUsers)
            : pb.collection('users').getFullList<UserModel>({
                sort: 'name',
              }),
        ])
        setProposals(pRes)
        setCustomers(cRes)
        setEmployees(eRes)
        setUsers(uRes)
      }
    } catch (err) {
      console.warn('Erro ao carregar dados do provisionamento de comissões:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [selectedAno, selectedMes, initialProposals, initialCustomers, initialEmployees, initialUsers])

  // Regras de comissão ativas da política vigente
  const rules = policy?.regras_json || DEFAULT_COMMISSION_RULES

  // Mapa rápido de clientes por id
  const customerMap = useMemo(() => {
    const map = new Map<string, CustomerModel>()
    customers.forEach((c) => map.set(c.id, c))
    return map
  }, [customers])

  // Mapa rápido de funcionários por user_id
  const employeeByUserId = useMemo(() => {
    const map = new Map<string, EmployeeModel>()
    employees.forEach((e) => {
      if (e.user) map.set(e.user, e)
    })
    return map
  }, [employees])

  // Mapa rápido de status de comissões por chave_registro
  const statusControlMap = useMemo(() => {
    const map = new Map<string, CommissionStatusControlModel>()
    statusControlList.forEach((s) => map.set(s.chave_registro, s))
    return map
  }, [statusControlList])

  // Filtrar propostas fechadas do mês selecionado
  const proposalsDoMes = useMemo(() => {
    const targetMonthPrefix = `${selectedAno}-${String(currentMonthNum).padStart(2, '0')}`

    return proposals.filter((p) => {
      // Proposta fechada / ganha
      const isClosed =
        p.status === 'Aceita' ||
        p.status === 'Em Andamento' ||
        p.status === 'Concluída' ||
        p.status === 'Contrato Gerado'
      if (!isClosed) return false

      if (selectedMes === 'all') return true

      const d = p.data || p.updated || p.created || ''
      const dStr = d.slice(0, 7)
      return dStr === targetMonthPrefix
    })
  }, [proposals, selectedAno, selectedMes, currentMonthNum])

  // Cálculo por vendedor
  const calculoPorVendedor: VendedorComissaoCalculada[] = useMemo(() => {
    const vendedorMap = new Map<
      string,
      {
        userId: string
        nome: string
        propostas: ProposalModel[]
      }
    >()

    proposalsDoMes.forEach((p) => {
      // Regra Item 3: Ao apurar comissões, se o cliente possui vendedor_responsavel definido,
      // ele é o vendedor responsável pela comissão da proposta. Fallback na proposta.
      const cliente = p.cliente ? customerMap.get(p.cliente) : null
      const uid =
        cliente?.vendedor_responsavel ||
        p.vendedor ||
        (p as any).consultor ||
        (p as any).responsavel ||
        'unassigned'

      const userObj = users.find((u) => u.id === uid)
      const nome =
        cliente?.expand?.vendedor_responsavel?.name ||
        userObj?.name ||
        userObj?.email ||
        p.expand?.vendedor?.name ||
        'Não atribuído'

      if (!vendedorMap.has(uid)) {
        vendedorMap.set(uid, {
          userId: uid,
          nome,
          propostas: [],
        })
      }
      vendedorMap.get(uid)!.propostas.push(p)
    })

    // Se o usuário logado for vendedor e não tiver fechamentos no mês, incluí-lo na lista
    if (currentUser?.id && !vendedorMap.has(currentUser.id)) {
      vendedorMap.set(currentUser.id, {
        userId: currentUser.id,
        nome: currentUser.name || currentUser.email || 'Meu Usuário',
        propostas: [],
      })
    }

    const lista: VendedorComissaoCalculada[] = []

    vendedorMap.forEach(({ userId, nome, propostas }) => {
      const emp = employeeByUserId.get(userId)
      const cargo = emp?.cargo || 'Comercial'

      const perfil = resolveUserCommissionProfile({
        isAdmin: isAdminOrGestor && userId === currentUser?.id,
        isGestor: isAdminOrGestor || cargo.toLowerCase().includes('gerente'),
        cargo,
      })

      let taxaNovo = rules.consultor.novo_cliente
      let taxaBase = rules.consultor.base
      if (perfil === 'executivo') {
        taxaNovo = rules.executivo.novo_cliente
        taxaBase = rules.executivo.base
      } else if (perfil === 'gerente' || perfil === 'admin') {
        taxaNovo = rules.gerente.novo_cliente
        taxaBase = rules.gerente.base
      }

      let totalVendas = 0
      let totalNovos = 0
      let totalBase = 0
      let comissaoNovosTotal = 0
      let comissaoBaseTotal = 0
      let somaDescontos = 0
      let somaPenalidades = 0

      const detalhes: VendedorComissaoCalculada['detalhesPropostas'] = []

      propostas.forEach((p) => {
        const val = Number((p as any).total || p.valor) || 0
        totalVendas += val

        const cliente = p.cliente ? customerMap.get(p.cliente) : null
        const clienteCriadoEm = cliente?.created || ''
        const targetMonthPrefix = `${selectedAno}-${String(currentMonthNum).padStart(2, '0')}`
        const clienteCriadoMesmoMes = clienteCriadoEm.startsWith(targetMonthPrefix)

        // Item 3: Lead ou Negociação = NOVO NEGÓCIO; Ativo = CLIENTE DA BASE
        const isNovoCliente =
          cliente?.status === 'Lead' ||
          cliente?.status === 'Negociação' ||
          !cliente?.vendedor_responsavel ||
          clienteCriadoMesmoMes ||
          cliente?.vendedor_responsavel !== userId

        if (isNovoCliente) {
          totalNovos += val
        } else {
          totalBase += val
        }

        let descPercentual = 0
        const descServ = Number(p.desconto_servicos_valor) || 0
        const descMat = Number(p.desconto_materiais_valor) || 0
        if (p.desconto_servicos_tipo === 'percentual' && descServ > 0) {
          descPercentual = Math.max(descPercentual, descServ)
        }
        if (p.desconto_materiais_tipo === 'percentual' && descMat > 0) {
          descPercentual = Math.max(descPercentual, descMat)
        }

        somaDescontos += descPercentual

        const fatorPenalidade = isNovoCliente
          ? rules.desconto_penalidade.por_um_porcento_novo
          : rules.desconto_penalidade.por_um_porcento_base

        const penalidadeDestaProposta = descPercentual * fatorPenalidade
        somaPenalidades += (val * penalidadeDestaProposta) / 100

        const taxaEfetiva = Math.max(
          0,
          (isNovoCliente ? taxaNovo : taxaBase) - penalidadeDestaProposta,
        )
        const comissaoDestaProposta = (val * taxaEfetiva) / 100

        if (isNovoCliente) {
          comissaoNovosTotal += comissaoDestaProposta
        } else {
          comissaoBaseTotal += comissaoDestaProposta
        }

        const chaveRegistro = `${mesAnoFormatted}_${userId}_${p.id}`
        const statusCtrl = statusControlMap.get(chaveRegistro)

        detalhes.push({
          id: p.id,
          numero: p.numero || 'S/N',
          clienteNome:
            p.expand?.cliente?.nome_fantasia ||
            p.expand?.cliente?.nome_razao ||
            cliente?.nome_fantasia ||
            cliente?.nome_razao ||
            'Cliente',
          isNovoCliente,
          valor: val,
          descontoPercentual: descPercentual,
          aliquotaAplicada: Number(taxaEfetiva.toFixed(2)),
          comissaoCalculada: Number(comissaoDestaProposta.toFixed(2)),
          chaveRegistro,
          statusControl: statusCtrl,
        })
      })

      const qtd = propostas.length
      const descMedio = qtd > 0 ? somaDescontos / qtd : 0
      const aliquotaEfetivaNovo = Math.max(
        0,
        taxaNovo - descMedio * rules.desconto_penalidade.por_um_porcento_novo,
      )
      const aliquotaEfetivaBase = Math.max(
        0,
        taxaBase - descMedio * rules.desconto_penalidade.por_um_porcento_base,
      )

      const comissaoFinal = comissaoNovosTotal + comissaoBaseTotal

      lista.push({
        userId,
        nome,
        cargo,
        perfil,
        totalVendasMes: totalVendas,
        totalNovosClientes: totalNovos,
        totalBaseCarteira: totalBase,
        qtdPropostas: qtd,
        aliquotaNovoClienteBase: taxaNovo,
        aliquotaBaseCarteira: taxaBase,
        aliquotaEfetivaNovoCliente: Number(aliquotaEfetivaNovo.toFixed(2)),
        aliquotaEfetivaBaseCarteira: Number(aliquotaEfetivaBase.toFixed(2)),
        descontoMedioPercentual: Number(descMedio.toFixed(1)),
        penalidadeDescontoTotal: Number(somaPenalidades.toFixed(2)),
        comissaoNovosClientes: Number(comissaoNovosTotal.toFixed(2)),
        comissaoBaseCarteira: Number(comissaoBaseTotal.toFixed(2)),
        comissaoTotal: Number(comissaoFinal.toFixed(2)),
        detalhesPropostas: detalhes,
      })
    })

    return lista.sort((a, b) => b.comissaoTotal - a.comissaoTotal)
  }, [
    proposalsDoMes,
    users,
    customerMap,
    employeeByUserId,
    statusControlMap,
    currentUser,
    isAdminOrGestor,
    rules,
    selectedAno,
    currentMonthNum,
    mesAnoFormatted,
  ])

  // Filtragem de visibilidade + filtro por vendedor específico
  const listaVisivel = useMemo(() => {
    let base = calculoPorVendedor
    if (!isAdminOrGestor) {
      base = base.filter((item) => item.userId === currentUser?.id)
    }

    if (vendedorFilter !== 'todos') {
      if (vendedorFilter === 'gerente_comercial') {
        base = base.filter(
          (item) => item.cargo.toLowerCase().includes('gerente') || item.perfil === 'gerente',
        )
      } else {
        base = base.filter((item) => item.userId === vendedorFilter)
      }
    }
    return base
  }, [calculoPorVendedor, isAdminOrGestor, currentUser, vendedorFilter])

  // Totalizadores gerais da lista visível
  const totaisGerais = useMemo(() => {
    return listaVisivel.reduce(
      (acc, item) => {
        acc.totalVendas += item.totalVendasMes
        acc.totalNovos += item.totalNovosClientes
        acc.totalBase += item.totalBaseCarteira
        acc.totalComissao += item.comissaoTotal
        acc.qtdPropostas += item.qtdPropostas
        return acc
      },
      {
        totalVendas: 0,
        totalNovos: 0,
        totalBase: 0,
        totalComissao: 0,
        qtdPropostas: 0,
      },
    )
  }, [listaVisivel])

  const toggleExpand = (uid: string) => {
    setExpandedUsers((prev) => ({ ...prev, [uid]: !prev[uid] }))
  }

  // Mudança rápida de status (APROVAR ou REPROVAR direto, ou abrir modal para PROGRAMAR / PAGAR)
  const handleQuickStatusChange = async (
    prop: VendedorComissaoCalculada['detalhesPropostas'][0],
    vend: VendedorComissaoCalculada,
    newStatus: CommissionStatusType,
  ) => {
    if (newStatus === 'PROGRAMADA' || newStatus === 'PAGA') {
      setActionModal({
        open: true,
        type: newStatus,
        chaveRegistro: prop.chaveRegistro,
        vendedorId: vend.userId,
        vendedorNome: vend.nome,
        propostaId: prop.id,
        propostaNumero: prop.numero,
        clienteNome: prop.clienteNome,
        valorComissao: prop.comissaoCalculada,
        data: new Date().toISOString().slice(0, 10),
        observacoes: '',
      })
      return
    }

    // APROVADA ou REPROVADA direto
    try {
      setLoading(true)
      await updateCommissionStatus({
        chave_registro: prop.chaveRegistro,
        mes_ano: mesAnoFormatted,
        vendedor_id: vend.userId,
        vendedor_nome: vend.nome,
        proposta_id: prop.id,
        proposta_numero: prop.numero,
        cliente_nome: prop.clienteNome,
        valor_base: prop.valor,
        percentual: prop.aliquotaAplicada,
        valor_comissao: prop.comissaoCalculada,
        status: newStatus,
        atualizado_por_nome: currentUser?.name || currentUser?.email || 'Administrador',
      })
      toast({
        title: `Comissão ${newStatus.toLowerCase()}!`,
        description: `Proposta #${prop.numero} do vendedor ${vend.nome} foi atualizada.`,
      })
      await fetchData()
      if (onRefresh) onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar comissão',
        description: err?.message || 'Falha na comunicação.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  const handleConfirmActionModal = async () => {
    if (!actionModal) return
    setSubmittingAction(true)
    try {
      await updateCommissionStatus({
        chave_registro: actionModal.chaveRegistro,
        mes_ano: mesAnoFormatted,
        vendedor_id: actionModal.vendedorId,
        vendedor_nome: actionModal.vendedorNome,
        proposta_id: actionModal.propostaId,
        proposta_numero: actionModal.propostaNumero,
        cliente_nome: actionModal.clienteNome,
        valor_comissao: actionModal.valorComissao,
        status: actionModal.type,
        data_programada: actionModal.type === 'PROGRAMADA' ? actionModal.data : undefined,
        data_pagamento: actionModal.type === 'PAGA' ? actionModal.data : undefined,
        observacoes: actionModal.observacoes,
        atualizado_por_nome: currentUser?.name || currentUser?.email || 'Administrador',
      })
      toast({
        title: `Comissão ${actionModal.type === 'PAGA' ? 'Paga' : 'Programada'} com sucesso!`,
        description: `Lançada como custo no módulo Financeiro (${formatCurrency(actionModal.valorComissao)}).`,
      })
      setActionModal(null)
      await fetchData()
      if (onRefresh) onRefresh()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar status',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSubmittingAction(false)
    }
  }

  const getPerfilBadge = (p: UserCommissionProfile) => {
    switch (p) {
      case 'consultor':
        return (
          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
            Consultor (3%/1%)
          </Badge>
        )
      case 'executivo':
        return (
          <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[10px]">
            Executivo (5%/1,5%)
          </Badge>
        )
      case 'gerente':
        return (
          <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-[10px]">
            Gerente (+Override)
          </Badge>
        )
      case 'admin':
        return <Badge className="bg-slate-800 text-white text-[10px]">Diretoria / Admin</Badge>
    }
  }

  const getStatusBadge = (status?: CommissionStatusType) => {
    switch (status) {
      case 'PAGA':
        return (
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white border-0 text-[10px] font-bold">
            <CheckCircle2 className="w-3 h-3 mr-1" /> PAGA
          </Badge>
        )
      case 'PROGRAMADA':
        return (
          <Badge className="bg-blue-600 hover:bg-blue-700 text-white border-0 text-[10px] font-bold">
            <Clock className="w-3 h-3 mr-1" /> PROGRAMADA
          </Badge>
        )
      case 'APROVADA':
        return (
          <Badge className="bg-amber-500 hover:bg-amber-600 text-white border-0 text-[10px] font-bold">
            <CheckCircle2 className="w-3 h-3 mr-1" /> APROVADA
          </Badge>
        )
      case 'REPROVADA':
        return (
          <Badge className="bg-rose-600 hover:bg-rose-700 text-white border-0 text-[10px] font-bold">
            <XCircle className="w-3 h-3 mr-1" /> REPROVADA
          </Badge>
        )
      default:
        return (
          <Badge variant="outline" className="text-slate-500 border-slate-300 text-[10px]">
            EM APURAÇÃO
          </Badge>
        )
    }
  }

  return (
    <Card className="border-emerald-200/80 shadow-sm bg-gradient-to-b from-emerald-50/25 via-white to-white overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-3 border-b border-slate-100 flex flex-col gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-xs">
              <Coins className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-base font-bold text-slate-900 leading-tight">
                  Provisionamento de Comissões — {currentMonthName} {selectedAno}
                </CardTitle>
                {policy && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono border-emerald-300 text-emerald-800 bg-emerald-50"
                  >
                    Política Oficial v{policy.versao}
                  </Badge>
                )}
                {allowStatusActions && (
                  <Badge className="bg-purple-100 text-purple-900 border-purple-300 text-[10px] font-bold">
                    Controle Financeiro Ativo
                  </Badge>
                )}
              </div>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Cálculo com filtros por período e vendedor, integrado ao Contas a Pagar
              </CardDescription>
            </div>
          </div>

          <div className="text-right bg-emerald-50 sm:bg-transparent p-2.5 sm:p-0 rounded-lg border sm:border-0 border-emerald-200">
            <span className="text-[10px] sm:text-xs text-slate-500 uppercase font-semibold block sm:inline mr-1">
              Total a Provisionar:
            </span>
            <strong className="text-base sm:text-lg font-bold text-emerald-700">
              {formatCurrency(totaisGerais.totalComissao)}
            </strong>
          </div>
        </div>

        {/* Barra de Filtros: Mês / Ano + Vendedor (Item 1) */}
        <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-slate-700 font-semibold">
              <Calendar className="w-3.5 h-3.5 text-slate-500" />
              <span>Competência:</span>
            </div>
            {/* Seletor de Mês */}
            <Select value={selectedMes} onValueChange={(val) => setSelectedMes(val)}>
              <SelectTrigger className="h-8 w-32 text-xs bg-white">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Ano Todo</SelectItem>
                {monthOptions.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Seletor de Ano */}
            <Select
              value={String(selectedAno)}
              onValueChange={(val) => setSelectedAno(Number(val))}
            >
              <SelectTrigger className="h-8 w-24 text-xs bg-white">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[selectedAno - 2, selectedAno - 1, selectedAno, selectedAno + 1].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Filtro por Vendedor */}
            {isAdminOrGestor && (
              <div className="flex items-center gap-1.5 ml-0 sm:ml-2">
                <Filter className="w-3.5 h-3.5 text-slate-500" />
                <Select value={vendedorFilter} onValueChange={(val) => setVendedorFilter(val)}>
                  <SelectTrigger className="h-8 w-44 sm:w-52 text-xs bg-white">
                    <SelectValue placeholder="Vendedor" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="todos">Todos os Vendedores</SelectItem>
                    <SelectItem value="gerente_comercial">★ Gerente Comercial</SelectItem>
                    {users.map((u) => (
                      <SelectItem key={u.id} value={u.id}>
                        {u.name || u.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <Button
            size="sm"
            variant="ghost"
            onClick={fetchData}
            disabled={loading}
            className="h-8 text-xs text-slate-600 hover:text-slate-900"
          >
            {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : null}
            Atualizar
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Aviso de regras ativas e política vigente */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Regras:{' '}
              <strong className="text-slate-800">
                Consultor ({rules.consultor.novo_cliente}% novos / {rules.consultor.base}% base)
              </strong>{' '}
              •{' '}
              <strong className="text-slate-800">
                Executivo ({rules.executivo.novo_cliente}% / {rules.executivo.base}%)
              </strong>{' '}
              •{' '}
              <strong className="text-slate-800">
                Gerente ({rules.gerente.novo_cliente}% / {rules.gerente.base}% + 1% override)
              </strong>
            </span>
          </div>
          <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200 shrink-0 font-medium">
            Penalidade desconto: −0,3% novos / −0,1% base a cada 1% de desconto
          </span>
        </div>

        {/* Lista de Vendedores */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-400">
            Carregando fechamentos e apurando comissões...
          </div>
        ) : listaVisivel.length === 0 ? (
          <div className="py-8 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200 p-6">
            <AlertCircle className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            <p className="text-xs font-semibold text-slate-700">
              Nenhuma venda fechada registrada para os filtros selecionados ({currentMonthName}{' '}
              {selectedAno}).
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Propostas nos status &ldquo;Aceita&rdquo;, &ldquo;Em Andamento&rdquo;,
              &ldquo;Concluída&rdquo; ou &ldquo;Contrato Gerado&rdquo; alimentam esta apuração
              automaticamente.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {listaVisivel.map((vend) => {
              const isExpanded = !!expandedUsers[vend.userId]

              return (
                <div
                  key={vend.userId}
                  className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs hover:border-emerald-300 transition-colors"
                >
                  {/* Linha Principal do Vendedor */}
                  <div
                    onClick={() => toggleExpand(vend.userId)}
                    className="p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/70 select-none transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-3">
                      <div className="p-2 rounded-lg bg-emerald-50 text-emerald-700 shrink-0 mt-0.5 sm:mt-0">
                        <UserCheck className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-bold text-sm text-slate-900">{vend.nome}</span>
                          {getPerfilBadge(vend.perfil)}
                          <span className="text-[11px] text-slate-500">
                            ({vend.qtdPropostas}{' '}
                            {vend.qtdPropostas === 1 ? 'proposta fechada' : 'propostas fechadas'})
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-3 flex-wrap">
                          <span>
                            Vendas no mês:{' '}
                            <strong className="text-slate-800">
                              {formatCurrency(vend.totalVendasMes)}
                            </strong>
                          </span>
                          <span>•</span>
                          <span>
                            Novos:{' '}
                            <strong className="text-emerald-700">
                              {formatCurrency(vend.totalNovosClientes)}
                            </strong>
                          </span>
                          <span>•</span>
                          <span>
                            Carteira:{' '}
                            <strong className="text-blue-700">
                              {formatCurrency(vend.totalBaseCarteira)}
                            </strong>
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-3 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
                      <div className="text-left sm:text-right">
                        <span className="text-[10px] text-slate-500 uppercase font-bold block">
                          Comissão a Provisionar
                        </span>
                        <strong className="text-base sm:text-lg font-bold text-emerald-700">
                          {formatCurrency(vend.comissaoTotal)}
                        </strong>
                      </div>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-slate-400 hover:text-slate-700"
                        onClick={(e) => {
                          e.stopPropagation()
                          toggleExpand(vend.userId)
                        }}
                      >
                        {isExpanded ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </Button>
                    </div>
                  </div>

                  {/* Painel Expandido com Composição do Cálculo */}
                  {isExpanded && (
                    <div className="border-t border-slate-150 bg-slate-50/70 p-3.5 sm:p-4 text-xs space-y-3">
                      {/* Grid de Composição */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                          <span className="text-[10px] font-bold text-slate-500 block uppercase">
                            Novos Clientes ({vend.aliquotaNovoClienteBase}%)
                          </span>
                          <div className="flex items-baseline justify-between mt-1">
                            <span className="text-slate-700">
                              {formatCurrency(vend.totalNovosClientes)}
                            </span>
                            <strong className="text-emerald-700">
                              {formatCurrency(vend.comissaoNovosClientes)}
                            </strong>
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Taxa efetiva pós-desconto: {vend.aliquotaEfetivaNovoCliente}%
                          </span>
                        </div>

                        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                          <span className="text-[10px] font-bold text-slate-500 block uppercase">
                            Carteira / Base ({vend.aliquotaBaseCarteira}%)
                          </span>
                          <div className="flex items-baseline justify-between mt-1">
                            <span className="text-slate-700">
                              {formatCurrency(vend.totalBaseCarteira)}
                            </span>
                            <strong className="text-blue-700">
                              {formatCurrency(vend.comissaoBaseCarteira)}
                            </strong>
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Taxa efetiva pós-desconto: {vend.aliquotaEfetivaBaseCarteira}%
                          </span>
                        </div>

                        <div className="bg-white p-2.5 rounded-lg border border-slate-200">
                          <span className="text-[10px] font-bold text-slate-500 block uppercase">
                            Penalidade por Descontos
                          </span>
                          <div className="flex items-baseline justify-between mt-1">
                            <span className="text-slate-700">
                              Média {vend.descontoMedioPercentual}% desc.
                            </span>
                            <strong className="text-rose-600">
                              −{formatCurrency(vend.penalidadeDescontoTotal)}
                            </strong>
                          </div>
                          <span className="text-[10px] text-slate-400 block mt-0.5">
                            Abatido da comissão bruta
                          </span>
                        </div>
                      </div>

                      {/* Lista de Propostas do Vendedor */}
                      <div className="space-y-1.5 pt-1">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block">
                          Propostas Fechadas no Período ({vend.detalhesPropostas.length})
                        </span>
                        {vend.detalhesPropostas.length === 0 ? (
                          <p className="text-[11px] text-slate-400 italic">
                            Nenhuma proposta fechada no mês.
                          </p>
                        ) : (
                          <div className="space-y-2 bg-white rounded-lg border border-slate-200 p-2.5">
                            {vend.detalhesPropostas.map((prop) => (
                              <div
                                key={prop.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between text-xs py-2 border-b last:border-b-0 border-slate-100 gap-2"
                              >
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <Badge variant="outline" className="font-mono text-[10px]">
                                      #{prop.numero}
                                    </Badge>
                                    <span className="font-semibold text-slate-800">
                                      {prop.clienteNome}
                                    </span>
                                    <Badge
                                      className={`text-[9px] ${
                                        prop.isNovoCliente
                                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                          : 'bg-blue-50 text-blue-700 border-blue-200'
                                      }`}
                                    >
                                      {prop.isNovoCliente ? 'Novo Cliente' : 'Carteira / Base'}
                                    </Badge>
                                    {/* Badge do Status Atual */}
                                    {getStatusBadge(prop.statusControl?.status)}
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                    <span>Venda: {formatCurrency(prop.valor)}</span>
                                    {prop.descontoPercentual > 0 && (
                                      <span className="text-rose-600">
                                        ({prop.descontoPercentual}% desc)
                                      </span>
                                    )}
                                    <span className="font-mono">[{prop.aliquotaAplicada}%]</span>
                                    {prop.statusControl?.data_programada && (
                                      <span>
                                        Prog.: {prop.statusControl.data_programada.slice(0, 10)}
                                      </span>
                                    )}
                                    {prop.statusControl?.data_pagamento && (
                                      <span>
                                        Pago em: {prop.statusControl.data_pagamento.slice(0, 10)}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px]">
                                  <strong className="text-emerald-700 font-mono text-sm">
                                    {formatCurrency(prop.comissaoCalculada)}
                                  </strong>

                                  {/* Ações de Controle de Comissões (Item 2) */}
                                  {allowStatusActions && (
                                    <div className="flex items-center gap-1">
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-[10px] text-amber-700 border-amber-300 hover:bg-amber-50"
                                        onClick={() =>
                                          handleQuickStatusChange(prop, vend, 'APROVADA')
                                        }
                                        title="Aprovar comissão"
                                      >
                                        Aprovar
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-[10px] text-blue-700 border-blue-300 hover:bg-blue-50"
                                        onClick={() =>
                                          handleQuickStatusChange(prop, vend, 'PROGRAMADA')
                                        }
                                        title="Programar pagamento no Financeiro"
                                      >
                                        Programar
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-[10px] text-emerald-700 border-emerald-300 hover:bg-emerald-50 font-bold"
                                        onClick={() => handleQuickStatusChange(prop, vend, 'PAGA')}
                                        title="Marcar como paga e quitar despesa"
                                      >
                                        Pagar
                                      </Button>
                                      <Button
                                        size="sm"
                                        variant="outline"
                                        className="h-7 px-2 text-[10px] text-rose-700 border-rose-300 hover:bg-rose-50"
                                        onClick={() =>
                                          handleQuickStatusChange(prop, vend, 'REPROVADA')
                                        }
                                        title="Reprovar comissão e estornar despesa"
                                      >
                                        Reprovar
                                      </Button>
                                    </div>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}

        {/* Rodapé Totalizador Geral */}
        {listaVisivel.length > 0 && (
          <div className="mt-4 pt-3 border-t border-slate-200 bg-emerald-50/50 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="text-xs text-slate-700 flex items-center gap-2">
              <Layers className="w-4 h-4 text-emerald-700 shrink-0" />
              <span>
                Totalizador Geral: <strong className="text-slate-900">{listaVisivel.length}</strong>{' '}
                vendedor(es) •{' '}
                <strong className="text-slate-900">{totaisGerais.qtdPropostas}</strong> propostas
                fechadas • Vendas:{' '}
                <strong className="text-slate-900">
                  {formatCurrency(totaisGerais.totalVendas)}
                </strong>{' '}
                (Novos: {formatCurrency(totaisGerais.totalNovos)} | Base:{' '}
                {formatCurrency(totaisGerais.totalBase)})
              </span>
            </div>
            <div className="text-right shrink-0">
              <span className="text-[11px] text-slate-600 mr-2 font-medium">
                Provisão Total RD:
              </span>
              <strong className="text-lg font-bold text-emerald-700">
                {formatCurrency(totaisGerais.totalComissao)}
              </strong>
            </div>
          </div>
        )}
      </CardContent>

      {/* Modal para Programar / Pagar Comissão */}
      <Dialog open={!!actionModal?.open} onOpenChange={(open) => !open && setActionModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              {actionModal?.type === 'PAGA' ? (
                <>
                  <DollarSign className="w-5 h-5 text-emerald-600" />
                  Confirmar Pagamento de Comissão
                </>
              ) : (
                <>
                  <Clock className="w-5 h-5 text-blue-600" />
                  Programar Comissão no Financeiro
                </>
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {actionModal?.type === 'PAGA'
                ? 'A comissão será marcada como PAGA e a despesa correspondente será liquidada no Financeiro.'
                : 'A comissão será marcada como PROGRAMADA e entrará como Contas a Pagar na data selecionada.'}
            </DialogDescription>
          </DialogHeader>

          {actionModal && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-500">Vendedor:</span>
                  <strong className="text-slate-800">{actionModal.vendedorNome}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Proposta:</span>
                  <span className="font-semibold text-slate-800">
                    #{actionModal.propostaNumero} — {actionModal.clienteNome}
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-700 font-bold">Valor da Comissão:</span>
                  <strong className="text-emerald-700 text-sm font-bold">
                    {formatCurrency(actionModal.valorComissao)}
                  </strong>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  {actionModal.type === 'PAGA' ? 'Data do Pagamento *' : 'Data Programada *'}
                </Label>
                <Input
                  type="date"
                  value={actionModal.data || ''}
                  onChange={(e) => setActionModal({ ...actionModal, data: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações / Comprovante
                </Label>
                <Textarea
                  value={actionModal.observacoes || ''}
                  onChange={(e) => setActionModal({ ...actionModal, observacoes: e.target.value })}
                  placeholder="Informações sobre banco, PIX ou referência de pagamento..."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setActionModal(null)}
              disabled={submittingAction}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              onClick={handleConfirmActionModal}
              disabled={submittingAction || !actionModal?.data}
              className={`text-xs text-white ${
                actionModal?.type === 'PAGA'
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-blue-700 hover:bg-blue-800'
              }`}
            >
              {submittingAction ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> Salvando...
                </>
              ) : actionModal?.type === 'PAGA' ? (
                'Confirmar Pagamento'
              ) : (
                'Programar Custo'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
export default ProvisionamentoComissoesCard
