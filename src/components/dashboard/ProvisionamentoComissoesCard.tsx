import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Coins,
  ChevronDown,
  ChevronUp,
  Percent,
  TrendingUp,
  UserCheck,
  AlertCircle,
  HelpCircle,
  Info,
  Calendar,
  Layers,
} from 'lucide-react'
import { formatCurrency, formatPercent } from '@/lib/formatters'
import {
  CommissionPolicyModel,
  ProposalModel,
  CustomerModel,
  UserModel,
  EmployeeModel,
} from '@/types/erp'
import {
  getActiveCommissionPolicy,
  DEFAULT_COMMISSION_RULES,
  resolveUserCommissionProfile,
  UserCommissionProfile,
} from '@/services/commissionPolicyService'

export interface ProvisionamentoComissoesCardProps {
  currentUser: any
  isAdminOrGestor?: boolean
  ano?: number
  mes?: number | string // '1'..'12' ou 'all'
  proposals?: ProposalModel[]
  customers?: CustomerModel[]
  employees?: EmployeeModel[]
  users?: UserModel[]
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
}) => {
  const [policy, setPolicy] = useState<CommissionPolicyModel | null>(null)
  const [proposals, setProposals] = useState<ProposalModel[]>(initialProposals || [])
  const [customers, setCustomers] = useState<CustomerModel[]>(initialCustomers || [])
  const [employees, setEmployees] = useState<EmployeeModel[]>(initialEmployees || [])
  const [users, setUsers] = useState<UserModel[]>(initialUsers || [])
  const [loading, setLoading] = useState<boolean>(!initialProposals)
  const [expandedUsers, setExpandedUsers] = useState<Record<string, boolean>>({})

  const currentYear = ano || new Date().getFullYear()
  const currentMonthNum = mes && mes !== 'all' ? Number(mes) : new Date().getMonth() + 1
  const monthNames = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]
  const currentMonthName = monthNames[currentMonthNum - 1] || 'Mês Atual'

  // Carregar dados caso não venham pelas props
  useEffect(() => {
    let isMounted = true
    const fetchData = async () => {
      try {
        const pol = await getActiveCommissionPolicy()
        if (isMounted) setPolicy(pol)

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
          if (isMounted) {
            setProposals(pRes)
            setCustomers(cRes)
            setEmployees(eRes)
            setUsers(uRes)
          }
        }
      } catch (err) {
        console.warn('Erro ao carregar dados do provisionamento de comissões:', err)
      } finally {
        if (isMounted) setLoading(false)
      }
    }

    fetchData()
    return () => {
      isMounted = false
    }
  }, [initialProposals, initialCustomers, initialEmployees, initialUsers])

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

  // Filtrar propostas fechadas do mês corrente selecionado
  const proposalsDoMes = useMemo(() => {
    const targetMonthPrefix = `${currentYear}-${String(currentMonthNum).padStart(2, '0')}`

    return proposals.filter((p) => {
      // Proposta fechada / ganha
      const isClosed =
        p.status === 'Aceita' ||
        p.status === 'Em Andamento' ||
        p.status === 'Concluída' ||
        p.status === 'Contrato Gerado'
      if (!isClosed) return false

      // Data de referência: data da proposta, updated ou created
      const d = p.data || p.updated || p.created || ''
      const dStr = d.slice(0, 7)
      return dStr === targetMonthPrefix
    })
  }, [proposals, currentYear, currentMonthNum])

  // Cálculo por vendedor
  const calculoPorVendedor: VendedorComissaoCalculada[] = useMemo(() => {
    // 1. Agrupar propostas por vendedor
    const vendedorMap = new Map<
      string,
      {
        userId: string
        nome: string
        propostas: ProposalModel[]
      }
    >()

    proposalsDoMes.forEach((p) => {
      const uid = p.vendedor || (p as any).consultor || (p as any).responsavel || 'unassigned'
      const nome =
        p.expand?.vendedor?.name ||
        users.find((u) => u.id === uid)?.name ||
        users.find((u) => u.id === uid)?.email ||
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

    // Se o usuário logado for vendedor e não tiver fechamentos no mês, incluí-lo na lista para ele ver o card zerado
    if (currentUser?.id && !vendedorMap.has(currentUser.id)) {
      vendedorMap.set(currentUser.id, {
        userId: currentUser.id,
        nome: currentUser.name || currentUser.email || 'Meu Usuário',
        propostas: [],
      })
    }

    // Calcular valores e regras para cada vendedor
    const lista: VendedorComissaoCalculada[] = []

    vendedorMap.forEach(({ userId, nome, propostas }) => {
      const emp = employeeByUserId.get(userId)
      const cargo = emp?.cargo || 'Comercial'

      const perfil = resolveUserCommissionProfile({
        isAdmin: isAdminOrGestor && userId === currentUser?.id,
        isGestor: isAdminOrGestor,
        cargo,
      })

      // Alíquotas base pelo perfil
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
        // Cliente é novo se não tinha vendedor_responsavel anterior ou se criado no mesmo mês/sem vendedor fixo
        // Se cliente tem vendedor_responsavel igual ao vendedor da proposta E foi cadastrado antes do mês da venda => carteira (base)
        const clienteCriadoEm = cliente?.created || ''
        const targetMonthPrefix = `${currentYear}-${String(currentMonthNum).padStart(2, '0')}`
        const clienteCriadoMesmoMes = clienteCriadoEm.startsWith(targetMonthPrefix)

        // Se tem vendedor_responsavel e foi criado antes => base / carteira. Caso contrário => novo cliente.
        const isNovoCliente =
          !cliente?.vendedor_responsavel ||
          clienteCriadoMesmoMes ||
          cliente?.vendedor_responsavel !== userId

        if (isNovoCliente) {
          totalNovos += val
        } else {
          totalBase += val
        }

        // Desconto da proposta (%)
        // Pode vir de desconto_servicos_valor ou desconto_materiais_valor ou percentual direto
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

        // Penalidade por desconto:
        // A cada 1% de desconto: -0.3% em novos clientes / -0.1% na base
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

    // Ordenar por maior comissão total
    return lista.sort((a, b) => b.comissaoTotal - a.comissaoTotal)
  }, [
    proposalsDoMes,
    users,
    customerMap,
    employeeByUserId,
    currentUser,
    isAdminOrGestor,
    rules,
    currentYear,
    currentMonthNum,
  ])

  // Filtragem de visibilidade:
  // Admin / Gestor vê todos
  // Consultor / Executivo vê apenas o próprio registro
  const listaVisivel = useMemo(() => {
    if (isAdminOrGestor) {
      return calculoPorVendedor
    }
    return calculoPorVendedor.filter((item) => item.userId === currentUser?.id)
  }, [calculoPorVendedor, isAdminOrGestor, currentUser])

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

  return (
    <Card className="border-emerald-200/80 shadow-sm bg-gradient-to-b from-emerald-50/25 via-white to-white overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-3 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-emerald-600 text-white shadow-xs">
            <Coins className="h-5 w-5" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <CardTitle className="text-base font-bold text-slate-900 leading-tight">
                Provisionamento de Comissões — {currentMonthName} {currentYear}
              </CardTitle>
              {policy && (
                <Badge
                  variant="outline"
                  className="text-[10px] font-mono border-emerald-300 text-emerald-800 bg-emerald-50"
                >
                  Política Oficial v{policy.versao}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs text-slate-500 mt-0.5">
              Cálculo automatizado com base na Política Comercial oficial e penalidade por desconto
            </CardDescription>
          </div>
        </div>

        {/* Resumo rápido do total no header mobile/desktop */}
        <div className="text-right bg-emerald-50 sm:bg-transparent p-2.5 sm:p-0 rounded-lg border sm:border-0 border-emerald-200">
          <span className="text-[10px] sm:text-xs text-slate-500 uppercase font-semibold block sm:inline mr-1">
            Total a Provisionar:
          </span>
          <strong className="text-base sm:text-lg font-bold text-emerald-700">
            {formatCurrency(totaisGerais.totalComissao)}
          </strong>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5 space-y-4">
        {/* Aviso de regras ativas e política vigente */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-600 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>
              Regras oficiais:{' '}
              <strong className="text-slate-800">
                Consultor ({rules.consultor.novo_cliente}% novos / {rules.consultor.base}% base)
              </strong>{' '}
              •{' '}
              <strong className="text-slate-800">
                Executivo ({rules.executivo.novo_cliente}% / {rules.executivo.base}%)
              </strong>{' '}
              •{' '}
              <strong className="text-slate-800">
                Gerente ({rules.gerente.novo_cliente}% / {rules.gerente.base}% + 1% override equipe)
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
              Nenhuma venda fechada registrada para {currentMonthName} de {currentYear}.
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
                          <div className="space-y-1 bg-white rounded-lg border border-slate-200 p-2">
                            {vend.detalhesPropostas.map((prop) => (
                              <div
                                key={prop.id}
                                className="flex flex-col sm:flex-row sm:items-center justify-between text-xs py-1.5 border-b last:border-b-0 border-slate-100 gap-1"
                              >
                                <div className="flex items-center gap-2">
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
                                </div>
                                <div className="flex items-center justify-between sm:justify-end gap-3 text-[11px]">
                                  <span className="text-slate-600">
                                    {formatCurrency(prop.valor)}
                                  </span>
                                  {prop.descontoPercentual > 0 && (
                                    <span className="text-rose-600">
                                      ({prop.descontoPercentual}% desc)
                                    </span>
                                  )}
                                  <span className="text-slate-500 font-mono">
                                    [{prop.aliquotaAplicada}%]
                                  </span>
                                  <strong className="text-emerald-700 font-mono">
                                    {formatCurrency(prop.comissaoCalculada)}
                                  </strong>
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
    </Card>
  )
}
