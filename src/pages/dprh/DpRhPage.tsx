import React, { useState, useEffect, useMemo } from 'react'
import {
  Users,
  Briefcase,
  FileText,
  GraduationCap,
  HeartHandshake,
  Palmtree,
  UserCheck,
  ShieldAlert,
  AlertOctagon,
  FileCheck2,
  Car,
  Lock,
  ShieldCheck,
  Building2,
  UserCog,
} from 'lucide-react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import {
  EmployeeModel,
  EmployeeItemModel,
  EmployeeAtestadoModel,
  VehicleModel,
  PartnerCompanyModel,
  PartnerEmployeeModel,
  PartnerDocumentModel,
  UserModel,
} from '@/types/erp'

// Sub-abas do DP (Funcionários)
import { DpDocumentosTab } from './DpDocumentosTab'
import { CnhFinesModule } from '@/components/employees/CnhFinesModule'
import { DpCursosTab } from './DpCursosTab'
import { DpBeneficiosTab } from './DpBeneficiosTab'
import { DpFeriasTab } from './DpFeriasTab'
import { DpAdmissaoDemissaoTab } from './DpAdmissaoDemissaoTab'
import { DpAcidentesTab } from './DpAcidentesTab'
import { DpSancoesTab } from './DpSancoesTab'
import { DpContratosPlaceholder } from './DpContratosPlaceholder'

// Sub-abas do RH (Funcionários)
import { RhCargosSalariosTab } from './RhCargosSalariosTab'
import { RhTalentosTab } from './RhTalentosTab'
import { RhBeneficiosTab } from './RhBeneficiosTab'

// Diálogos de EPIs e Atestados reutilizados da área de funcionários
import { EmployeeItemsDialog } from '../employees/EmployeeItemsDialog'
import { EmployeeAtestadosDialog } from '../employees/EmployeeAtestadosDialog'

// Componente da nova aba Contratados (Terceirizados)
import { PartnerCompaniesTab } from '@/components/dprh/PartnerCompaniesTab'
import {
  listPartnerCompanies,
  listPartnerEmployees,
  listPartnerDocuments,
} from '@/services/partnerService'

export default function DpRhPage() {
  const { user, canManageDpRh, isFuncionarioOnly, isAdmin, isGestor, isSupervisor, isCoordenador } =
    useAuth()

  // Se o usuário tem perfil de gestão (Admin, Gestor, Supervisor ou Coordenador)
  const isGestorOuLider = isAdmin || isGestor || isSupervisor || isCoordenador || canManageDpRh
  const canManage = isGestorOuLider

  // Aba principal de topo: "Funcionários" vs "Contratados (Terceirizados)"
  const [colabTab, setColabTab] = useState<'funcionarios' | 'terceirizados'>('funcionarios')

  // Seção interna da aba Funcionários: DP ou RH
  const [mainSection, setMainSection] = useState<'dp' | 'rh'>('dp')

  // Sub-aba ativa em DP
  const [dpTab, setDpTab] = useState<string>('documentos')

  // Sub-aba ativa em RH
  const [rhTab, setRhTab] = useState<string>('cargos')

  // Dados centrais de funcionários
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [employeeItems, setEmployeeItems] = useState<EmployeeItemModel[]>([])
  const [employeeAtestados, setEmployeeAtestados] = useState<EmployeeAtestadoModel[]>([])
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [systemUsers, setSystemUsers] = useState<UserModel[]>([])

  // Dados de empresas parceiras, colaboradores e documentos
  const [partnerCompanies, setPartnerCompanies] = useState<PartnerCompanyModel[]>([])
  const [partnerEmployees, setPartnerEmployees] = useState<PartnerEmployeeModel[]>([])
  const [partnerDocuments, setPartnerDocuments] = useState<PartnerDocumentModel[]>([])

  const [loading, setLoading] = useState(true)

  // Diálogos de EPIs e Atestados
  const [itemsDialogOpen, setItemsDialogOpen] = useState(false)
  const [itemsDialogMode, setItemsDialogMode] = useState<'epi' | 'tools_uniforms'>('epi')
  const [selectedEmpForItems, setSelectedEmpForItems] = useState<EmployeeModel | null>(null)

  const [atestadosDialogOpen, setAtestadosDialogOpen] = useState(false)
  const [selectedEmpForAtestados, setSelectedEmpForAtestados] = useState<EmployeeModel | null>(null)

  const loadData = async () => {
    setLoading(true)
    try {
      const [eRes, itemsRes, atestRes, vRes, usersRes, pCompaniesRes, pEmployeesRes, pDocsRes] =
        await Promise.all([
          pb.collection('employees').getFullList<EmployeeModel>({ sort: 'nome' }),
          pb
            .collection('employee_items')
            .getFullList<EmployeeItemModel>({
              sort: '-data_entrega',
              expand: 'funcionario',
            })
            .catch(() => [] as EmployeeItemModel[]),
          pb
            .collection('employee_atestados')
            .getFullList<EmployeeAtestadoModel>({
              sort: '-data_emissao',
              expand: 'funcionario',
            })
            .catch(() => [] as EmployeeAtestadoModel[]),
          pb
            .collection('vehicles')
            .getFullList<VehicleModel>({ sort: 'placa' })
            .catch(() => [] as VehicleModel[]),
          pb
            .collection('users')
            .getFullList<UserModel>({ sort: 'name' })
            .catch(() => [] as UserModel[]),
          listPartnerCompanies(),
          pb
            .collection('partner_employees')
            .getFullList<PartnerEmployeeModel>({ sort: 'nome_completo' })
            .catch(() => [] as PartnerEmployeeModel[]),
          pb
            .collection('partner_documents')
            .getFullList<PartnerDocumentModel>({
              sort: '-created',
              expand: 'colaborador,empresa',
            })
            .catch(() => [] as PartnerDocumentModel[]),
        ])

      setEmployees(eRes)
      setEmployeeItems(itemsRes)
      setEmployeeAtestados(atestRes)
      setVehicles(vRes)
      setSystemUsers(usersRes)
      setPartnerCompanies(pCompaniesRes)
      setPartnerEmployees(pEmployeesRes)
      setPartnerDocuments(pDocsRes)
    } catch (err) {
      console.error('Erro ao carregar dados da Área de Colaboradores:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Determinar o funcionário logado (para o funcionário comum)
  const loggedEmployee = useMemo(() => {
    if (!user) return null
    return (
      employees.find((e) => e.user === user.id) ||
      employees.find(
        (e) => e.email && user.email && e.email.toLowerCase() === user.email.toLowerCase(),
      ) ||
      null
    )
  }, [employees, user])

  // Colaboradores visíveis na aba Funcionários:
  // REGRA RESTAURADA: usuário comum vê SOMENTE o histórico do próprio cadastro;
  // Admin / Gestor / Supervisor / Coordenador veem todos.
  const visibleEmployees = useMemo(() => {
    if (!isGestorOuLider) {
      if (loggedEmployee) return [loggedEmployee]
      const selfList = employees.filter(
        (e) =>
          e.user === user?.id ||
          (e.email && user?.email && e.email.toLowerCase() === user.email.toLowerCase()),
      )
      return selfList
    }
    return employees
  }, [employees, isGestorOuLider, loggedEmployee, user])

  // Contadores gerais para badges da aba Funcionários
  const stats = useMemo(() => {
    const ativos = employees.filter((e) => e.status === 'Ativo').length
    const ferias = employees.filter((e) => e.status === 'Férias').length
    const desligados = employees.filter(
      (e) => e.status === 'Desligado' || !!e.data_desligamento,
    ).length
    return {
      total: employees.length,
      ativos,
      ferias,
      desligados,
    }
  }, [employees])

  // Contadores para terceirizados
  const partnerStats = useMemo(() => {
    const totalEmpresas = partnerCompanies.length
    const ativasEmpresas = partnerCompanies.filter((c) => c.status !== 'Inativo').length
    const totalColaboradores = partnerEmployees.filter((e) => e.status !== 'Inativo').length
    const totalDocs = partnerDocuments.length
    return {
      totalEmpresas,
      ativasEmpresas,
      totalColaboradores,
      totalDocs,
    }
  }, [partnerCompanies, partnerEmployees, partnerDocuments])

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho Oficial: Área de Colaboradores */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-850 to-teal-950 p-6 rounded-2xl text-white shadow-sm border border-slate-800">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="p-2 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30">
              <Users className="h-6 w-6" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">Área de Colaboradores</h1>
            <Badge className="bg-teal-500/20 text-teal-200 border-teal-500/40 text-xs font-bold">
              Quadro Unificado
            </Badge>
            {!isGestorOuLider && (
              <Badge
                variant="outline"
                className="bg-slate-800/80 text-amber-300 border-amber-500/40 text-[10px]"
              >
                <Lock className="h-3 w-3 mr-1" />
                Acesso ao próprio cadastro
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Gestão integrada de equipe própria (Funcionários CLT) e técnicos parceiros (Contratados
            / Terceirizados) com controle de NRs, documentos e histórico operacional.
          </p>
        </div>

        {/* Resumo rápido de acordo com a aba ativa */}
        <div className="flex items-center gap-3 shrink-0">
          {colabTab === 'funcionarios' ? (
            <>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[80px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  Ativos
                </span>
                <span className="text-lg font-black text-emerald-400 font-mono">
                  {stats.ativos}
                </span>
              </div>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[80px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  Férias
                </span>
                <span className="text-lg font-black text-amber-400 font-mono">{stats.ferias}</span>
              </div>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[80px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  Total
                </span>
                <span className="text-lg font-black text-teal-300 font-mono">{stats.total}</span>
              </div>
            </>
          ) : (
            <>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[85px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  Parceiras
                </span>
                <span className="text-lg font-black text-teal-300 font-mono">
                  {partnerStats.ativasEmpresas}
                </span>
              </div>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[95px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  Contratados
                </span>
                <span className="text-lg font-black text-emerald-400 font-mono">
                  {partnerStats.totalColaboradores}
                </span>
              </div>
              <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[80px]">
                <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
                  NRs/Docs
                </span>
                <span className="text-lg font-black text-amber-300 font-mono">
                  {partnerStats.totalDocs}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* ============================================================ */}
      {/* SELETOR SUPERIOR: FUNCIONÁRIOS vs CONTRATADOS (TERCEIRIZADOS)*/}
      {/* ============================================================ */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setColabTab('funcionarios')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
            colabTab === 'funcionarios'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <UserCog className="h-4 w-4" />
          <span>Funcionários</span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              colabTab === 'funcionarios'
                ? 'bg-teal-400 text-slate-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Quadro Interno ({stats.total})
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setColabTab('terceirizados')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
            colabTab === 'terceirizados'
              ? 'bg-teal-800 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Building2 className="h-4 w-4" />
          <span>Contratados (Terceirizados)</span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              colabTab === 'terceirizados'
                ? 'bg-emerald-400 text-emerald-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Empresas &amp; Técnicos ({partnerStats.totalColaboradores})
          </Badge>
        </button>
      </div>

      {/* ============================================================ */}
      {/* ABA 1: FUNCIONÁRIOS (DP / RH ORIGINAL COM HISTÓRICO PRÓPRIO)  */}
      {/* ============================================================ */}
      {colabTab === 'funcionarios' && (
        <div className="space-y-4">
          {/* Seletor DP vs RH */}
          <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
            <button
              type="button"
              onClick={() => setMainSection('dp')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mainSection === 'dp'
                  ? 'bg-slate-850 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <Briefcase className="h-3.5 w-3.5" />
              <span>Departamento Pessoal (DP)</span>
            </button>

            <button
              type="button"
              onClick={() => setMainSection('rh')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                mainSection === 'rh'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <HeartHandshake className="h-3.5 w-3.5" />
              <span>Recursos Humanos (RH)</span>
            </button>
          </div>

          {/* Sub-abas de DP */}
          {mainSection === 'dp' && (
            <div className="space-y-4">
              <Tabs value={dpTab} onValueChange={setDpTab} className="w-full">
                <div className="overflow-x-auto pb-1">
                  <TabsList className="bg-slate-100 p-1 rounded-xl h-auto flex-wrap gap-1">
                    <TabsTrigger
                      value="documentos"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <FileText className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Documentos &amp; Pastas Digitais
                    </TabsTrigger>

                    <TabsTrigger
                      value="cursos"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <GraduationCap className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Cursos &amp; NRs
                    </TabsTrigger>

                    <TabsTrigger
                      value="beneficios"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <HeartHandshake className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Benefícios dos Colaboradores
                    </TabsTrigger>

                    <TabsTrigger
                      value="ferias"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <Palmtree className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                      Controle de Férias CLT
                    </TabsTrigger>

                    <TabsTrigger
                      value="admissao-demissao"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <UserCheck className="h-3.5 w-3.5 mr-1.5 text-blue-600" />
                      Admissão &amp; Demissão
                    </TabsTrigger>

                    <TabsTrigger
                      value="acidentes"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <ShieldAlert className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                      Acidentes / CAT
                    </TabsTrigger>

                    <TabsTrigger
                      value="sancoes"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <AlertOctagon className="h-3.5 w-3.5 mr-1.5 text-amber-600" />
                      Sanções Disciplinares
                    </TabsTrigger>

                    <TabsTrigger
                      value="epis-atestados"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <ShieldCheck className="h-3.5 w-3.5 mr-1.5 text-teal-800" />
                      EPIs &amp; Atestados
                    </TabsTrigger>

                    <TabsTrigger
                      value="multas-cnh"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <Car className="h-3.5 w-3.5 mr-1.5 text-rose-600" />
                      Multas &amp; Pontuação CNH
                    </TabsTrigger>

                    <TabsTrigger
                      value="contratos"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-slate-900 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <FileCheck2 className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                      Contratos (Em Definição)
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* Sub-aba 1: Documentos do Colaborador */}
                <TabsContent value="documentos" className="pt-2">
                  <DpDocumentosTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    currentEmployeeId={loggedEmployee?.id}
                  />
                </TabsContent>

                {/* Sub-aba 2: Cursos e NRs */}
                <TabsContent value="cursos" className="pt-2">
                  <DpCursosTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    currentEmployeeId={loggedEmployee?.id}
                  />
                </TabsContent>

                {/* Sub-aba 3: Benefícios por Colaborador */}
                <TabsContent value="beneficios" className="pt-2">
                  <DpBeneficiosTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    onEmployeeUpdated={loadData}
                  />
                </TabsContent>

                {/* Sub-aba 4: Férias CLT */}
                <TabsContent value="ferias" className="pt-2">
                  <DpFeriasTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    onEmployeeUpdated={loadData}
                  />
                </TabsContent>

                {/* Sub-aba 5: Admissão e Demissão */}
                <TabsContent value="admissao-demissao" className="pt-2">
                  <DpAdmissaoDemissaoTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    onEmployeeUpdated={loadData}
                  />
                </TabsContent>

                {/* Sub-aba 6: Acidentes de Trabalho / CAT */}
                <TabsContent value="acidentes" className="pt-2">
                  <DpAcidentesTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    currentEmployeeId={loggedEmployee?.id}
                  />
                </TabsContent>

                {/* Sub-aba 7: Sanções Disciplinares */}
                <TabsContent value="sancoes" className="pt-2">
                  <DpSancoesTab
                    employees={visibleEmployees}
                    canManage={canManage}
                    onEmployeeUpdated={loadData}
                  />
                </TabsContent>

                {/* Sub-aba 8: Acesso Rápido a EPIs e Atestados Médicos */}
                <TabsContent value="epis-atestados" className="pt-2 space-y-4">
                  <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">
                          EPIs, Ferramentas &amp; Atestados Médicos
                        </h3>
                        <p className="text-xs text-slate-500">
                          Fichas de entrega com CA, assinatura de entrega e prontuário de
                          afastamentos por colaborador.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                      {visibleEmployees.map((emp) => {
                        const empItems = employeeItems.filter((i) => i.funcionario === emp.id)
                        const empAtestados = employeeAtestados.filter(
                          (a) => a.funcionario === emp.id,
                        )

                        return (
                          <div
                            key={emp.id}
                            className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                          >
                            <div className="flex items-start justify-between">
                              <div>
                                <h4 className="text-xs font-bold text-slate-900">{emp.nome}</h4>
                                <p className="text-[11px] text-slate-500">{emp.cargo}</p>
                              </div>
                              <Badge variant="outline" className="text-[10px]">
                                {emp.tipo_contrato || 'CLT'}
                              </Badge>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-[11px]">
                              <div className="p-2 bg-white rounded-lg border border-slate-100">
                                <span className="text-slate-400 block text-[10px]">
                                  EPIs / Itens
                                </span>
                                <strong className="text-slate-800 font-mono">
                                  {empItems.length} registrado(s)
                                </strong>
                              </div>
                              <div className="p-2 bg-white rounded-lg border border-slate-100">
                                <span className="text-slate-400 block text-[10px]">Atestados</span>
                                <strong className="text-slate-800 font-mono">
                                  {empAtestados.length} anexo(s)
                                </strong>
                              </div>
                            </div>

                            <div className="flex gap-2 pt-1 border-t border-slate-200/60">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedEmpForItems(emp)
                                  setItemsDialogMode('epi')
                                  setItemsDialogOpen(true)
                                }}
                                className="flex-1 h-7 text-[11px] text-teal-800 border-teal-200 hover:bg-teal-50"
                              >
                                <ShieldCheck className="h-3 w-3 mr-1" />
                                EPIs &amp; CA
                              </Button>

                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedEmpForAtestados(emp)
                                  setAtestadosDialogOpen(true)
                                }}
                                className="flex-1 h-7 text-[11px] text-blue-800 border-blue-200 hover:bg-blue-50"
                              >
                                <FileText className="h-3 w-3 mr-1" />
                                Atestados
                              </Button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  </div>
                </TabsContent>

                {/* Sub-aba: Multas & Pontuação CNH */}
                <TabsContent value="multas-cnh" className="pt-2">
                  <CnhFinesModule
                    canManage={canManage}
                    currentUserId={user?.id}
                    currentEmployee={loggedEmployee}
                    employees={visibleEmployees}
                    vehicles={vehicles}
                    onDataChanged={loadData}
                  />
                </TabsContent>

                {/* Sub-aba 9: Contratos de Trabalho (Placeholder reservado) */}
                <TabsContent value="contratos" className="pt-2">
                  <DpContratosPlaceholder />
                </TabsContent>
              </Tabs>
            </div>
          )}

          {/* Sub-abas de RH */}
          {mainSection === 'rh' && (
            <div className="space-y-4">
              <Tabs value={rhTab} onValueChange={setRhTab} className="w-full">
                <div className="overflow-x-auto pb-1">
                  <TabsList className="bg-teal-50/70 border border-teal-200/60 p-1 rounded-xl h-auto flex-wrap gap-1">
                    <TabsTrigger
                      value="cargos"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-950 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <Briefcase className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Plano de Cargos &amp; Faixas Salariais
                    </TabsTrigger>

                    <TabsTrigger
                      value="talentos"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-950 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <Users className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Banco de Talentos &amp; Currículos
                    </TabsTrigger>

                    <TabsTrigger
                      value="catalogo-beneficios"
                      className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-950 data-[state=active]:shadow-2xs rounded-lg py-2 px-3"
                    >
                      <HeartHandshake className="h-3.5 w-3.5 mr-1.5 text-teal-700" />
                      Tabela Corporativa de Benefícios (RH)
                    </TabsTrigger>
                  </TabsList>
                </div>

                {/* Sub-aba RH 1: Cargos e Faixas Salariais */}
                <TabsContent value="cargos" className="pt-2">
                  <RhCargosSalariosTab canManage={canManage} />
                </TabsContent>

                {/* Sub-aba RH 2: Banco de Talentos */}
                <TabsContent value="talentos" className="pt-2">
                  <RhTalentosTab canManage={canManage} />
                </TabsContent>

                {/* Sub-aba RH 3: Tabela Central de Benefícios do RH */}
                <TabsContent value="catalogo-beneficios" className="pt-2">
                  <RhBeneficiosTab canManage={canManage} onCatalogChanged={loadData} />
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>
      )}

      {/* ============================================================ */}
      {/* ABA 2: CONTRATADOS (TERCEIRIZADOS)                           */}
      {/* ============================================================ */}
      {colabTab === 'terceirizados' && (
        <PartnerCompaniesTab
          companies={partnerCompanies}
          employees={partnerEmployees}
          documents={partnerDocuments}
          systemUsers={systemUsers}
          currentUserId={user?.id}
          canManage={canManage}
          onRefresh={loadData}
        />
      )}

      {/* Diálogos Globais de EPIs e Atestados */}
      {selectedEmpForItems && (
        <EmployeeItemsDialog
          open={itemsDialogOpen}
          onOpenChange={setItemsDialogOpen}
          employee={selectedEmpForItems}
          mode={itemsDialogMode}
          canManage={canManage}
          isSelfEmployee={loggedEmployee?.id === selectedEmpForItems?.id}
          items={employeeItems.filter((i) => i.funcionario === selectedEmpForItems.id)}
          onItemUpdated={loadData}
        />
      )}

      {selectedEmpForAtestados && (
        <EmployeeAtestadosDialog
          open={atestadosDialogOpen}
          onOpenChange={setAtestadosDialogOpen}
          employee={selectedEmpForAtestados}
          canManage={canManage}
          isSelfEmployee={loggedEmployee?.id === selectedEmpForAtestados?.id}
          atestados={employeeAtestados.filter((a) => a.funcionario === selectedEmpForAtestados.id)}
          onAtestadosUpdated={loadData}
        />
      )}
    </div>
  )
}
