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
  FolderLock,
  Layers,
  Sparkles,
  Lock,
  User,
  Clock,
  ShieldCheck,
  Calendar,
} from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { EmployeeModel, EmployeeItemModel, EmployeeAtestadoModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'

// Sub-abas do DP
import { DpDocumentosTab } from './DpDocumentosTab'
import { CnhFinesModule } from '@/components/employees/CnhFinesModule'
import { VehicleModel } from '@/types/erp'
import { DpCursosTab } from './DpCursosTab'
import { DpBeneficiosTab } from './DpBeneficiosTab'
import { DpFeriasTab } from './DpFeriasTab'
import { DpAdmissaoDemissaoTab } from './DpAdmissaoDemissaoTab'
import { DpAcidentesTab } from './DpAcidentesTab'
import { DpSancoesTab } from './DpSancoesTab'
import { DpContratosPlaceholder } from './DpContratosPlaceholder'

// Sub-abas do RH
import { RhCargosSalariosTab } from './RhCargosSalariosTab'
import { RhTalentosTab } from './RhTalentosTab'
import { RhBeneficiosTab } from './RhBeneficiosTab'

// Diálogos de EPIs e Atestados reutilizados da área de funcionários
import { EmployeeItemsDialog } from '../employees/EmployeeItemsDialog'
import { EmployeeAtestadosDialog } from '../employees/EmployeeAtestadosDialog'

export default function DpRhPage() {
  const { user, canManageDpRh, isFuncionarioOnly, isAdmin, isGestor } = useAuth()

  // Se o usuário tem permissão de gerenciar DP/RH
  const canManage = canManageDpRh || isAdmin || isGestor

  // Seção principal: DP ou RH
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
      const [eRes, itemsRes, atestRes, vRes] = await Promise.all([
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
      ])
      setEmployees(eRes)
      setEmployeeItems(itemsRes)
      setEmployeeAtestados(atestRes)
      setVehicles(vRes)
    } catch (err) {
      console.error('Erro ao carregar dados de DP/RH:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Determinar o colaborador logado (para o funcionário comum)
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

  // Colaboradores visíveis: se funcionário comum sem gestão, apenas ele próprio
  const visibleEmployees = useMemo(() => {
    if (!canManage && isFuncionarioOnly) {
      if (loggedEmployee) return [loggedEmployee]
      return employees.filter(
        (e) =>
          e.user === user?.id ||
          (e.email && user?.email && e.email.toLowerCase() === user.email.toLowerCase()),
      )
    }
    return employees
  }, [employees, canManage, isFuncionarioOnly, loggedEmployee, user])

  // Contadores gerais para badges informativos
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

  return (
    <div className="space-y-6 pb-12">
      {/* Cabeçalho do Módulo DP / RH */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-slate-900 via-slate-850 to-teal-950 p-6 rounded-2xl text-white shadow-sm border border-slate-800">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="p-2 rounded-xl bg-teal-500/20 text-teal-300 border border-teal-500/30">
              <Users className="h-6 w-6" />
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight">
              Departamento Pessoal &amp; RH
            </h1>
            <Badge className="bg-teal-500/20 text-teal-200 border-teal-500/40 text-xs font-bold">
              Módulo Oficial
            </Badge>
            {!canManage && (
              <Badge
                variant="outline"
                className="bg-slate-800/80 text-amber-300 border-amber-500/40 text-[10px]"
              >
                <Lock className="h-3 w-3 mr-1" />
                Modo Consulta (Próprio Histórico)
              </Badge>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
            Gestão unificada de documentos, férias CLT, cursos e NRs, atestados, benefícios,
            admissão/demissão, tabela salarial e banco de talentos da RD Engenharia.
          </p>
        </div>

        {/* Resumo rápido do quadro */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="bg-slate-800/80 border border-slate-700/60 rounded-xl px-3.5 py-2 text-center min-w-[80px]">
            <span className="text-[10px] text-slate-400 block uppercase font-bold tracking-wider">
              Ativos
            </span>
            <span className="text-lg font-black text-emerald-400 font-mono">{stats.ativos}</span>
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
        </div>
      </div>

      {/* Seletor Principal: DP (Departamento Pessoal) vs RH (Recursos Humanos) */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setMainSection('dp')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            mainSection === 'dp'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <Briefcase className="h-4 w-4" />
          <span>Departamento Pessoal (DP)</span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              mainSection === 'dp'
                ? 'bg-teal-500 text-slate-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Operacional &amp; CLT
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setMainSection('rh')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            mainSection === 'rh'
              ? 'bg-teal-800 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <HeartHandshake className="h-4 w-4" />
          <span>Recursos Humanos (RH)</span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              mainSection === 'rh'
                ? 'bg-teal-400 text-teal-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Estratégico &amp; Vagas
          </Badge>
        </button>
      </div>

      {/* ============================================================ */}
      {/* SEÇÃO DP — DEPARTAMENTO PESSOAL                              */}
      {/* ============================================================ */}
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
                      Fichas de entrega com CA, assinatura de entrega e prontuário de afastamentos
                      por colaborador.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {visibleEmployees.map((emp) => {
                    const empItems = employeeItems.filter((i) => i.funcionario === emp.id)
                    const empAtestados = employeeAtestados.filter((a) => a.funcionario === emp.id)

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
                            <span className="text-slate-400 block text-[10px]">EPIs / Itens</span>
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
                employees={employees}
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

      {/* ============================================================ */}
      {/* SEÇÃO RH — RECURSOS HUMANOS                                  */}
      {/* ============================================================ */}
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
