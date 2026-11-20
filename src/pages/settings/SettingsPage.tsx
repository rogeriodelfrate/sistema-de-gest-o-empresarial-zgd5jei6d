import React, { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { rdAssinaturaUrl } from '@/assets/assinatura'
import { CompanySettingsModel, EmployeeModel, UserRole } from '@/types/erp'
import { formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import FiscalModule from '@/pages/fiscal/FiscalModule'
import { PwaSettingsCard } from '@/components/pwa/PwaSettingsCard'
import { EmailSmtpSettingsCard } from '@/components/settings/EmailSmtpSettingsCard'
import { PricingSettingsTab } from '@/components/settings/PricingSettingsTab'
import { CombinedRulesTab } from '@/components/settings/CombinedRulesTab'
import {
  Settings,
  Building,
  Users,
  Receipt,
  UserPlus,
  Edit2,
  KeyRound,
  Save,
  Loader2,
  Trash2,
  CreditCard,
  PenTool,
  Layers,
  Smartphone,
  MapPin,
  Navigation,
  Mail,
  ShieldCheck,
  FileText,
  ExternalLink,
  ListTodo,
  Package,
  Check,
  Network,
  Plus,
  AlertCircle,
  Briefcase,
  UserCheck,
  Calculator,
  Scale,
  Building2,
} from 'lucide-react'
import { geocodeAddress } from '@/services/geolocationService'
import { captureCurrentCoordinates } from '@/services/timeClockService'
import { CepSmartInput } from '@/components/common/CepSmartInput'
import { CepAddressResult } from '@/services/cepService'
import { getErrorMessage, extractFieldErrors } from '@/lib/pocketbase/errors'
import { saveCompanySettings, formatCompanyFieldErrors } from '@/lib/companySettingsPayload'
import { SignatureUploadField } from '@/components/settings/SignatureUploadField'
import { ParceiroPerfisCard } from '@/components/settings/ParceiroPerfisCard'

import {
  AccessLevel,
  DEFAULT_PERMISSIONS_BY_LEVEL,
  ModulePermissionActions,
  PermissionsMatrix,
  SYSTEM_MODULES,
} from '@/contexts/AuthContext'

const ACCESS_LEVELS_LIST: AccessLevel[] = [
  'Administrador',
  'Gestor',
  'Consultor Comercial',
  'Supervisor',
  'Técnico',
  'Operacional',
  'Administrativo',
  'Funcionário',
]

interface UserItem {
  id: string
  name: string
  email: string
  role: UserRole
  nivelAcesso?: AccessLevel
  roles?: AccessLevel[]
  permissions?: PermissionsMatrix
  roleId?: string
}

const VALID_SETTINGS_TABS = [
  'geral',
  'precificacao',
  'combinados',
  'usuarios',
  'fiscal',
  'smtp',
  'app-pwa',
  'lgpd',
] as const

export default function SettingsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const tabParam = searchParams.get('tab')
  const initialTab = tabParam && VALID_SETTINGS_TABS.includes(tabParam as any) ? tabParam : 'geral'

  const [activeTab, setActiveTab] = useState<string>(initialTab)

  const handleTabChange = (val: string) => {
    setActiveTab(val)
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (val === 'geral') {
          next.delete('tab')
        } else {
          next.set('tab', val)
        }
        return next
      },
      { replace: true },
    )
  }

  useEffect(() => {
    if (tabParam && VALID_SETTINGS_TABS.includes(tabParam as any) && tabParam !== activeTab) {
      setActiveTab(tabParam)
    }
  }, [tabParam])
  const { user: currentUser, role: currentRole, hasPermission, isAdmin, isGestor } = useAuth()
  const { toast } = useToast()

  // Company Settings
  const [companySettings, setCompanySettings] = useState<CompanySettingsModel | null>(null)
  const [companyCep, setCompanyCep] = useState('')
  const [companyForm, setCompanyForm] = useState({
    nome: 'RD ENGENHARIA E SEGURANÇA',
    cnpj: '34.324.237/0001-40',
    ie: '126.453.909.116',
    codigo_tributacao_municipal: '001',
    endereco: 'São Paulo - SP',
    latitude: undefined as number | undefined,
    longitude: undefined as number | undefined,
    email_contato: 'contato@rdengenharia.com.br',
    telefone: '11 2638-3215',
    slogan: 'Engenharia Elétrica, CFTV e Controle de Acesso',
    responsavel_tecnico: 'Rogerio Del Frate',
    crea_responsavel: 'CREA-SP 5062839210',
    chave_pix: '34.324.237/0001-40',
    dados_bancarios: 'Banco Itaú Ag 1234 C/C 56789-0',
    logo_url: '',
    assinatura_url: rdAssinaturaUrl,
    assinatura_contador_url: '',
    carimbo_contabilidade_url: '',
    parceiro_nome: '',
    parceiro_endereco: '',
    parceiro_cnpj: '',
    parceiro_contato_nome: '',
    parceiro_contato_info: '',
    parceiro_assinatura_url: '',
    parceiro_logomarca_url: '',
    texto_padrao_proposta: '',
    texto_padrao_garantia: '',
    texto_padrao_pagamento: '',
    texto_padrao_observacoes: '',
    tipo_operacao: 'Ambos' as 'Ambos' | 'Produtos' | 'Serviços',
    meios_pagamento_disponiveis: [
      'Transferência Bancária',
      'Boleto',
      'Cartão de Crédito',
      'Cartão de Débito',
      'Pix',
      'Dinheiro',
      'Link de Pagamento',
    ] as string[],
  })
  const [fetchingCompanyGeo, setFetchingCompanyGeo] = useState(false)
  const [capturingCompanyGps, setCapturingCompanyGps] = useState(false)
  const [newMeioText, setNewMeioText] = useState('')
  const [savingCompany, setSavingCompany] = useState(false)

  // Users Management
  const [users, setUsers] = useState<UserItem[]>([])
  const [employeesList, setEmployeesList] = useState<EmployeeModel[]>([])
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [userModalOpen, setUserModalOpen] = useState(false)
  const [editingUser, setEditingUser] = useState<UserItem | null>(null)
  const [submittingUser, setSubmittingUser] = useState(false)
  const [selectedModuleKey, setSelectedModuleKey] = useState<string>('dashboard')
  const [deleteUserDialogOpen, setDeleteUserDialogOpen] = useState(false)
  const [userToDelete, setUserToDelete] = useState<UserItem | null>(null)
  const [deletingUser, setDeletingUser] = useState(false)

  const [userFormData, setUserFormData] = useState({
    name: '',
    email: '',
    password: '',
    nivelAcesso: 'Operacional' as AccessLevel,
    roles: ['Operacional'] as AccessLevel[],
    employeeId: '',
    permissions: JSON.parse(
      JSON.stringify(DEFAULT_PERMISSIONS_BY_LEVEL['Operacional']),
    ) as PermissionsMatrix,
  })

  // Departments Management (Item 2)
  interface DepartmentItem {
    id: string
    nome: string
    codigo?: string
    cor?: string
    descricao?: string
    ativo?: boolean
    created?: string
    updated?: string
  }
  const [departments, setDepartments] = useState<DepartmentItem[]>([])
  const [loadingDepartments, setLoadingDepartments] = useState(false)
  const [departmentCounts, setDepartmentCounts] = useState<
    Record<string, { employees: number; positions: number }>
  >({})
  const [deptModalOpen, setDeptModalOpen] = useState(false)
  const [editingDept, setEditingDept] = useState<DepartmentItem | null>(null)
  const [deptForm, setDeptForm] = useState({
    nome: '',
    codigo: '',
    cor: '#0d9488',
    descricao: '',
    ativo: true,
  })
  const [savingDept, setSavingDept] = useState(false)
  const [deptToDelete, setDeptToDelete] = useState<DepartmentItem | null>(null)
  const [deleteDeptModalOpen, setDeleteDeptModalOpen] = useState(false)
  const [deletingDept, setDeletingDept] = useState(false)

  const loadDepartmentsData = async () => {
    setLoadingDepartments(true)
    try {
      const [deptList, empList, posList] = await Promise.all([
        pb.collection('departments').getFullList<DepartmentItem>({ sort: 'created' }),
        pb
          .collection('employees')
          .getFullList<{ id: string; departamento?: string }>({
            fields: 'id,departamento',
          })
          .catch(() => []),
        pb
          .collection('rh_job_positions')
          .getFullList<{ id: string; departamento?: string }>({
            fields: 'id,departamento',
          })
          .catch(() => []),
      ])

      setDepartments(deptList)

      // Calcular vínculos com colaboradores e cargos
      const counts: Record<string, { employees: number; positions: number }> = {}
      deptList.forEach((d) => {
        counts[d.id] = { employees: 0, positions: 0 }
      })

      empList.forEach((emp) => {
        if (emp.departamento && counts[emp.departamento]) {
          counts[emp.departamento].employees += 1
        }
      })

      posList.forEach((pos) => {
        const dVal = (pos.departamento || '').trim().toLowerCase()
        if (!dVal) return
        // Pode ser vinculado por ID ou pelo nome do departamento
        deptList.forEach((d) => {
          if (
            d.id === pos.departamento ||
            d.nome.toLowerCase() === dVal ||
            (d.codigo && d.codigo.toLowerCase() === dVal)
          ) {
            counts[d.id].positions += 1
          }
        })
      })

      setDepartmentCounts(counts)
    } catch (err) {
      console.error('Erro ao carregar departamentos:', err)
    } finally {
      setLoadingDepartments(false)
    }
  }

  const handleOpenCreateDept = () => {
    setEditingDept(null)
    setDeptForm({
      nome: '',
      codigo: '',
      cor: '#0d9488',
      descricao: '',
      ativo: true,
    })
    setDeptModalOpen(true)
  }

  const handleOpenEditDept = (dept: DepartmentItem) => {
    setEditingDept(dept)
    setDeptForm({
      nome: dept.nome || '',
      codigo: dept.codigo || '',
      cor: dept.cor || '#0d9488',
      descricao: dept.descricao || '',
      ativo: dept.ativo !== false,
    })
    setDeptModalOpen(true)
  }

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!deptForm.nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome do departamento.',
        variant: 'destructive',
      })
      return
    }

    setSavingDept(true)
    try {
      const payload = {
        nome: deptForm.nome.trim(),
        codigo: deptForm.codigo.trim().toUpperCase() || null,
        cor: deptForm.cor || '#0d9488',
        descricao: deptForm.descricao.trim(),
        ativo: deptForm.ativo,
      }

      if (editingDept) {
        await pb.collection('departments').update(editingDept.id, payload)
        toast({ title: 'Departamento atualizado com sucesso!' })
      } else {
        await pb.collection('departments').create(payload)
        toast({ title: 'Departamento criado com sucesso!' })
      }
      setDeptModalOpen(false)
      loadDepartmentsData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar departamento',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setSavingDept(false)
    }
  }

  const handlePromptDeleteDept = (dept: DepartmentItem) => {
    setDeptToDelete(dept)
    setDeleteDeptModalOpen(true)
  }

  const handleConfirmDeleteDept = async () => {
    if (!deptToDelete) return
    const v = departmentCounts[deptToDelete.id] || { employees: 0, positions: 0 }
    if (v.employees > 0 || v.positions > 0) {
      toast({
        title: 'Exclusão bloqueada',
        description: `O departamento possui vínculos ativos (${v.employees} colaboradores, ${v.positions} cargos). Realavanque ou desvincule antes de excluir.`,
        variant: 'destructive',
      })
      return
    }

    setDeletingDept(true)
    try {
      await pb.collection('departments').delete(deptToDelete.id)
      toast({ title: 'Departamento excluído com sucesso!' })
      setDeleteDeptModalOpen(false)
      setDeptToDelete(null)
      loadDepartmentsData()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir departamento',
        description: getErrorMessage(err),
        variant: 'destructive',
      })
    } finally {
      setDeletingDept(false)
    }
  }

  // Carregar dados gerais da empresa
  const loadCompanyData = async () => {
    try {
      const res = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
        filter: 'singleton_key = "only"',
      })
      if (res.length > 0) {
        setCompanySettings(res[0])
        const rawEnd = res[0].endereco || 'São Paulo - SP'
        const cepMatch = rawEnd.match(/\b\d{5}-?\d{3}\b/)
        if (cepMatch) {
          setCompanyCep(
            cepMatch[0].length === 8
              ? `${cepMatch[0].slice(0, 5)}-${cepMatch[0].slice(5)}`
              : cepMatch[0],
          )
        }
        setCompanyForm({
          nome: res[0].nome || 'RD ENGENHARIA E SEGURANÇA',
          cnpj: formatCPFCNPJ(res[0].cnpj || '34.324.237/0001-40'),
          ie: res[0].ie || '126.453.909.116',
          codigo_tributacao_municipal: res[0].codigo_tributacao_municipal || '001',
          endereco: rawEnd,
          latitude: typeof res[0].latitude === 'number' ? res[0].latitude : undefined,
          longitude: typeof res[0].longitude === 'number' ? res[0].longitude : undefined,
          email_contato: res[0].email_contato || 'contato@rd-engseg.com',
          telefone: res[0].telefone || '11 2638-3215',
          slogan:
            res[0].slogan || 'Engenharia Elétrica, CFTV, Controle de Acesso e Segurança Eletrônica',
          responsavel_tecnico: res[0].responsavel_tecnico || 'Rogério Del Frate',
          crea_responsavel: res[0].crea_responsavel || 'CREA-SP 5069874521',
          chave_pix: res[0].chave_pix || '34.324.237/0001-40',
          dados_bancarios: res[0].dados_bancarios || 'Banco Santander (033) Ag 3412 CC 13004521-9',
          logo_url: res[0].logo_url || rdLogoUrl,
          assinatura_url: res[0].assinatura_url || rdAssinaturaUrl,
          assinatura_contador_url: res[0].assinatura_contador_url || '',
          carimbo_contabilidade_url: res[0].carimbo_contabilidade_url || '',
          parceiro_nome: res[0].parceiro_nome || '',
          parceiro_endereco: res[0].parceiro_endereco || '',
          parceiro_cnpj: res[0].parceiro_cnpj || '',
          parceiro_contato_nome: res[0].parceiro_contato_nome || '',
          parceiro_contato_info: res[0].parceiro_contato_info || '',
          parceiro_assinatura_url: res[0].parceiro_assinatura_url || '',
          parceiro_logomarca_url: res[0].parceiro_logomarca_url || '',
          texto_padrao_proposta: res[0].texto_padrao_proposta || '',
          texto_padrao_garantia: res[0].texto_padrao_garantia || '',
          texto_padrao_pagamento: res[0].texto_padrao_pagamento || '',
          texto_padrao_observacoes: res[0].texto_padrao_observacoes || '',
          tipo_operacao: (res[0].tipo_operacao as any) || 'Ambos',
          meios_pagamento_disponiveis:
            Array.isArray(res[0].meios_pagamento_disponiveis) &&
            res[0].meios_pagamento_disponiveis.length > 0
              ? res[0].meios_pagamento_disponiveis
              : [
                  'Transferência Bancária',
                  'Boleto',
                  'Cartão de Crédito',
                  'Cartão de Débito',
                  'Pix',
                  'Dinheiro',
                  'Link de Pagamento',
                ],
        })
      }
    } catch (err) {
      console.error(err)
    }
  }

  // Carregar usuários, papéis e funcionários para vínculo
  const loadUsersData = async () => {
    setLoadingUsers(true)
    try {
      const [usersRes, rolesRes, empRes] = await Promise.all([
        pb.collection('users').getFullList(),
        pb.collection('user_roles').getFullList(),
        pb
          .collection('employees')
          .getFullList<EmployeeModel>({ sort: 'nome' })
          .catch(() => []),
      ])

      setEmployeesList(empRes as EmployeeModel[])

      const mapped: UserItem[] = usersRes.map((u: any) => {
        const r = rolesRes.find((roleRec: any) => roleRec.user === u.id)
        const isMaster = u.email === 'rogeriodelfrate@gmail.com'
        const nivel = (r?.nivel_acesso ||
          (r?.role === 'Admin' || isMaster ? 'Administrador' : 'Operacional')) as AccessLevel
        const userRolesArr =
          Array.isArray(r?.roles) && r.roles.length > 0
            ? r.roles
            : isMaster
              ? ['Administrador', 'Técnico', 'Consultor Comercial']
              : [nivel]

        return {
          id: u.id,
          name: u.name || '',
          email: u.email || '',
          role: (r?.role as UserRole) || (isMaster ? 'Admin' : 'Operador'),
          nivelAcesso: nivel,
          roles: userRolesArr,
          permissions:
            r?.permissions ||
            DEFAULT_PERMISSIONS_BY_LEVEL[nivel] ||
            DEFAULT_PERMISSIONS_BY_LEVEL['Administrador'],
          roleId: r?.id,
        }
      })
      setUsers(mapped)
    } catch (err) {
      console.error(err)
    } finally {
      setLoadingUsers(false)
    }
  }

  useEffect(() => {
    loadCompanyData()
    loadUsersData()
    loadDepartmentsData()
  }, [])

  // Geocodificação automática para sede da empresa
  const triggerCompanyGeocoding = async () => {
    if (!companyForm.endereco?.trim()) {
      toast({
        title: 'Endereço vazio',
        description: 'Preencha o endereço comercial para obter as coordenadas.',
        variant: 'destructive',
      })
      return
    }

    setFetchingCompanyGeo(true)
    try {
      const geo = await geocodeAddress({ logradouro: companyForm.endereco })
      if (geo) {
        setCompanyForm((prev) => ({
          ...prev,
          latitude: geo.latitude,
          longitude: geo.longitude,
        }))
        toast({
          title: 'Coordenadas da sede obtidas',
          description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
        })
      } else {
        toast({
          title: 'Endereço não localizado',
          description:
            'Não foi possível converter o endereço em coordenadas automaticamente. Use o botão GPS ou insira manualmente.',
          variant: 'destructive',
        })
      }
    } catch (err) {
      console.warn('Geocodificação sede falhou:', err)
    } finally {
      setFetchingCompanyGeo(false)
    }
  }

  // Captura do GPS na sede da empresa
  const handleCaptureCompanyGps = async () => {
    setCapturingCompanyGps(true)
    try {
      const res = await captureCurrentCoordinates()
      if (res.withoutGeo || res.latitude == null || res.longitude == null) {
        toast({
          title: 'Não foi possível capturar GPS',
          description: res.error || 'Verifique as permissões de localização no navegador.',
          variant: 'destructive',
        })
      } else {
        setCompanyForm((prev) => ({
          ...prev,
          latitude: res.latitude,
          longitude: res.longitude,
        }))
        toast({
          title: 'GPS da sede capturado!',
          description: `Lat: ${res.latitude.toFixed(5)}, Lon: ${res.longitude.toFixed(5)} (±${Math.round(res.accuracy || 0)}m)`,
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao capturar GPS',
        description: err?.message || 'Falha ao acessar sensores de localização.',
        variant: 'destructive',
      })
    } finally {
      setCapturingCompanyGps(false)
    }
  }

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingCompany(true)
    try {
      await saveCompanySettings(
        companySettings?.id ?? null,
        companyForm,
        pb.collection('company_settings'),
      )
      toast({ title: 'Dados da empresa salvos com sucesso!' })
      loadCompanyData()
    } catch (err: unknown) {
      const fieldErrors = extractFieldErrors(err)
      const fieldMsg = formatCompanyFieldErrors(fieldErrors)
      toast({
        title: fieldMsg ? 'Erro ao salvar — verifique os campos' : 'Erro ao salvar',
        description:
          fieldMsg || (err instanceof Error ? err.message : 'Falha ao salvar os dados da empresa.'),
        variant: 'destructive',
      })
    } finally {
      setSavingCompany(false)
    }
  }

  const handleOpenCreateUser = () => {
    setEditingUser(null)
    const initialLevel: AccessLevel = 'Consultor Comercial'
    setUserFormData({
      name: '',
      email: '',
      password: '',
      nivelAcesso: initialLevel,
      roles: [initialLevel],
      employeeId: '',
      permissions: JSON.parse(JSON.stringify(DEFAULT_PERMISSIONS_BY_LEVEL[initialLevel])),
    })
    setSelectedModuleKey('dashboard')
    setUserModalOpen(true)
  }

  const handleOpenEditUser = (u: UserItem) => {
    setEditingUser(u)
    const level: AccessLevel =
      u.nivelAcesso || (u.role === 'Admin' ? 'Administrador' : 'Operacional')
    const userRoles = Array.isArray(u.roles) && u.roles.length > 0 ? [...u.roles] : [level]
    const currentPerms = u.permissions
      ? JSON.parse(JSON.stringify(u.permissions))
      : JSON.parse(
          JSON.stringify(
            DEFAULT_PERMISSIONS_BY_LEVEL[level] || DEFAULT_PERMISSIONS_BY_LEVEL['Administrador'],
          ),
        )

    // Encontrar funcionário atualmente vinculado (por id do user ou por email)
    const linkedEmp =
      employeesList.find((e) => e.user === u.id) ||
      employeesList.find(
        (e) => e.email && u.email && e.email.toLowerCase() === u.email.toLowerCase(),
      )

    setUserFormData({
      name: u.name,
      email: u.email,
      password: '',
      nivelAcesso: level,
      roles: userRoles,
      employeeId: linkedEmp ? linkedEmp.id : '',
      permissions: currentPerms,
    })
    setSelectedModuleKey('dashboard')
    setUserModalOpen(true)
  }

  const handleDeleteUser = async () => {
    if (!userToDelete) return
    setDeletingUser(true)
    try {
      if (userToDelete.roleId) {
        try {
          await pb.collection('user_roles').delete(userToDelete.roleId)
        } catch {
          // ignora se já excluído
        }
      }
      await pb.collection('users').delete(userToDelete.id)
      toast({ title: 'Usuário excluído com sucesso!' })
      setDeleteUserDialogOpen(false)
      setUserToDelete(null)
      loadUsersData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir usuário', description: err?.message, variant: 'destructive' })
    } finally {
      setDeletingUser(false)
    }
  }

  const handleSaveUser = async (e: React.FormEvent) => {
    e.preventDefault()
    setSubmittingUser(true)

    const roleName = userFormData.nivelAcesso === 'Administrador' ? 'Admin' : 'Operador'

    try {
      let targetUserId = ''

      if (editingUser) {
        targetUserId = editingUser.id
        // Atualizar usuário - enviar email APENAS se alterado em relação ao original
        const userUpdatePayload: Record<string, unknown> = {
          name: userFormData.name,
        }
        const cleanEmail = (userFormData.email || '').trim()
        const originalEmail = (editingUser.email || '').trim()
        if (cleanEmail && cleanEmail.toLowerCase() !== originalEmail.toLowerCase()) {
          userUpdatePayload.email = cleanEmail
        }
        if (userFormData.password && userFormData.password.trim() !== '') {
          userUpdatePayload.password = userFormData.password
          userUpdatePayload.passwordConfirm = userFormData.password
        }

        await pb.collection('users').update(editingUser.id, userUpdatePayload)

        const rolePayload = {
          role: roleName,
          nivel_acesso: userFormData.nivelAcesso,
          roles: userFormData.roles,
          permissions: userFormData.permissions,
        }

        // Atualizar ou criar user_roles
        if (editingUser.roleId) {
          await pb.collection('user_roles').update(editingUser.roleId, rolePayload)
        } else {
          await pb.collection('user_roles').create({
            user: editingUser.id,
            ...rolePayload,
          })
        }
        toast({ title: 'Usuário e permissões atualizados com sucesso!' })
      } else {
        // Criar novo usuário
        const newUser = await pb.collection('users').create({
          name: userFormData.name,
          email: userFormData.email,
          password: userFormData.password || 'Mudar@123',
          passwordConfirm: userFormData.password || 'Mudar@123',
        })
        targetUserId = newUser.id

        // Criar papel com matriz de permissões
        await pb.collection('user_roles').create({
          user: newUser.id,
          role: roleName,
          nivel_acesso: userFormData.nivelAcesso,
          roles: userFormData.roles,
          permissions: userFormData.permissions,
        })
        toast({ title: 'Novo usuário criado com sucesso!' })
      }

      // Sincronizar vínculo de funcionário (employees.user)
      // Tolerar usuários sem funcionário vinculado (employeeId vazio/nulo, ex.: Rafael)
      if (targetUserId) {
        try {
          // Se selecionou um funcionário válido, atualiza o funcionário com o user ID
          if (userFormData.employeeId && userFormData.employeeId.trim() !== '') {
            // Desvincular outros que apontavam para este mesmo usuário
            for (const emp of employeesList) {
              if (emp.user === targetUserId && emp.id !== userFormData.employeeId) {
                await pb.collection('employees').update(emp.id, { user: null })
              }
            }
            await pb.collection('employees').update(userFormData.employeeId, {
              user: targetUserId,
            })
          } else {
            // Nenhum funcionário selecionado: se havia algum vinculado a esse usuário, desvincula apenas se existir vínculo prévio
            const vinculado = employeesList.find((emp) => emp.user === targetUserId)
            if (vinculado) {
              await pb.collection('employees').update(vinculado.id, { user: null })
            }
          }
        } catch (errEmp) {
          console.error('Erro ao sincronizar vínculo com funcionário:', errEmp)
        }
      }

      setUserModalOpen(false)
      loadUsersData()
    } catch (err: any) {
      console.error('Erro ao salvar usuário:', err)
      let detailedMsg = getErrorMessage(err) || err?.message || 'Erro ao salvar usuário'
      const errData = err?.data?.data || err?.data
      if (errData && typeof errData === 'object' && !Array.isArray(errData)) {
        const fieldErrors = Object.entries(errData)
          .map(([field, errVal]: [string, any]) => {
            const msg =
              typeof errVal === 'string' ? errVal : errVal?.message || JSON.stringify(errVal)
            return `${field}: ${msg}`
          })
          .filter(Boolean)
          .join(' | ')
        if (fieldErrors) {
          detailedMsg += ` (${fieldErrors})`
        }
      }
      toast({ title: 'Erro ao salvar usuário', description: detailedMsg, variant: 'destructive' })
    } finally {
      setSubmittingUser(false)
    }
  }

  const handleSendResetEmail = async (email: string) => {
    try {
      await pb.collection('users').requestPasswordReset(email)
      toast({
        title: 'E-mail enviado',
        description: `Link de redefinição de senha enviado para ${email}.`,
      })
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    }
  }

  const getRoleBadge = (u: UserItem) => {
    const level = u.nivelAcesso || (u.role === 'Admin' ? 'Administrador' : 'Operacional')
    const extraRoles = (u.roles || []).filter((r) => r !== level)
    return (
      <div className="flex flex-col items-center gap-1">
        <Badge className="bg-teal-100 text-teal-900 border-teal-200 font-semibold">{level}</Badge>
        {extraRoles.length > 0 && (
          <div className="flex flex-wrap gap-1 justify-center max-w-[220px]">
            {extraRoles.map((r, i) => (
              <span
                key={i}
                className="text-[10px] bg-slate-100 text-slate-700 px-1.5 py-0.2 rounded border border-slate-200"
              >
                +{r}
              </span>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-16">
      {/* Header */}
      <div>
        <h2 className="text-xl font-bold tracking-tight text-slate-900">
          Configurações do Sistema
        </h2>
        <p className="text-xs text-slate-500">
          Gerencie os dados cadastrais da empresa, equipe e permissões de acesso, além dos
          parâmetros fiscais.
        </p>
      </div>

      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
        <TabsList className="bg-slate-100 p-1 border border-slate-200">
          <TabsTrigger value="geral" className="text-xs flex items-center gap-1.5">
            <Building className="h-3.5 w-3.5" /> Dados da Empresa
          </TabsTrigger>
          <TabsTrigger
            value="precificacao"
            className="text-xs flex items-center gap-1.5 font-semibold text-blue-900 bg-amber-50/50"
          >
            <Calculator className="h-3.5 w-3.5 text-amber-600" /> Precificação
          </TabsTrigger>
          <TabsTrigger
            value="combinados"
            className="text-xs flex items-center gap-1.5 font-semibold text-teal-900 bg-teal-50/70"
          >
            <Scale className="h-3.5 w-3.5 text-teal-700" /> Combinados &amp; Regras
          </TabsTrigger>
          <TabsTrigger value="usuarios" className="text-xs flex items-center gap-1.5">
            <Users className="h-3.5 w-3.5" /> Usuários & Permissões
          </TabsTrigger>
          <TabsTrigger value="fiscal" className="text-xs flex items-center gap-1.5">
            <Receipt className="h-3.5 w-3.5" /> Parâmetros Fiscais
          </TabsTrigger>
          <TabsTrigger value="smtp" className="text-xs flex items-center gap-1.5">
            <Mail className="h-3.5 w-3.5" /> E-mail (SMTP)
          </TabsTrigger>
          <TabsTrigger value="app-pwa" className="text-xs flex items-center gap-1.5">
            <Smartphone className="h-3.5 w-3.5" /> App Celular &amp; PWA
          </TabsTrigger>
          <TabsTrigger value="lgpd" className="text-xs flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-blue-600" /> LGPD &amp; Privacidade
          </TabsTrigger>
        </TabsList>

        {/* TAB: PRECIFICAÇÃO (CADEIA OFICIAL, TAXA ADM E TABELAS) */}
        <TabsContent value="precificacao" className="space-y-6">
          <PricingSettingsTab />
        </TabsContent>

        {/* TAB: COMBINADOS & REGRAS */}
        <TabsContent value="combinados" className="space-y-6">
          <CombinedRulesTab />
        </TabsContent>

        {/* TAB: APP CELULAR & PWA */}
        <TabsContent value="app-pwa" className="space-y-6">
          <PwaSettingsCard />
        </TabsContent>

        {/* TAB: LGPD & PRIVACIDADE */}
        <TabsContent value="lgpd" className="space-y-6">
          <Card className="border-slate-200 shadow-sm bg-white">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-blue-600" />
                    Conformidade LGPD &amp; Proteção de Dados
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Gerenciamento do programa de conformidade, termos de privacidade e solicitações
                    de titulares.
                  </CardDescription>
                </div>
                <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-xs">
                  Lei nº 13.709/2018
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-5 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <FileText className="h-4 w-4 text-blue-600" />
                    Termo e Política de Privacidade
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Visualizar ou consultar os registros de aceite dos colaboradores ao acessar o
                    sistema.
                  </p>
                  <div className="pt-2 flex gap-2">
                    <a href="/lgpd" target="_blank" rel="noopener noreferrer">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="text-xs gap-1.5 border-slate-300"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                        Ver Termo Vigente
                      </Button>
                    </a>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/60 space-y-2">
                  <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-teal-600" />
                    Canal do Titular de Dados
                  </h4>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Acompanhamento formal das solicitações enviadas por clientes, colaboradores e
                    fornecedores no prazo legal (15 dias).
                  </p>
                  <div className="pt-2">
                    <Link to="/lgpd-gestao">
                      <Button
                        type="button"
                        size="sm"
                        className="text-xs bg-blue-700 hover:bg-blue-800 text-white gap-1.5"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Acessar Gestão LGPD
                      </Button>
                    </Link>
                  </div>
                </div>

                <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/40 space-y-2">
                  <h4 className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-blue-700" />
                    Encarregado de Dados (DPO)
                  </h4>
                  <div className="space-y-1 text-xs text-slate-700">
                    <div className="font-semibold text-slate-900">
                      Rogério Delfrate Estevão de Almeida
                    </div>
                    <a
                      href="mailto:rogerio.delfrate@rd-engseg.com"
                      className="text-blue-700 hover:underline block truncate font-mono text-[11px]"
                    >
                      rogerio.delfrate@rd-engseg.com
                    </a>
                    <span className="text-[11px] text-slate-500 block pt-1">
                      Nomeado formalmente conforme Art. 41 da Lei nº 13.709/2018 (LGPD).
                    </span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Card: Conformidade LGPD — Próximos Passos (Fase 2) */}
          <Card className="border-amber-200 shadow-sm bg-white">
            <CardHeader className="pb-3 border-b border-slate-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                    <ListTodo className="h-4 w-4 text-amber-600" />
                    Conformidade LGPD — Próximos Passos (Fase 2)
                  </CardTitle>
                  <CardDescription className="text-xs text-slate-500 mt-0.5">
                    Roadmap interno de conformidade: itens pendentes de implementação no sistema.
                  </CardDescription>
                </div>
                <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-xs shrink-0">
                  3 pendentes
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-5 space-y-3">
              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 flex items-start gap-3">
                <Checkbox checked={false} disabled className="mt-0.5" aria-label="Item pendente" />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900">
                      Anonimização de dados ao desligar funcionário
                    </h4>
                    <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] px-2 py-0 shrink-0">
                      Pendente
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Ex-funcionário: anonimizar nome, CPF e contatos preservando integralmente os
                    registros trabalhistas e fiscais obrigatórios.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 flex items-start gap-3">
                <Checkbox checked={false} disabled className="mt-0.5" aria-label="Item pendente" />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900">
                      Restrição de visualização de atestados médicos
                    </h4>
                    <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] px-2 py-0 shrink-0">
                      Pendente
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Dado de saúde sensível: ocultar conteúdo e diagnóstico de gestores sem permissão
                    específica de acesso a atestados.
                  </p>
                </div>
              </div>

              <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/60 flex items-start gap-3">
                <Checkbox checked={false} disabled className="mt-0.5" aria-label="Item pendente" />
                <div className="flex-1 min-w-0 space-y-1">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <h4 className="text-xs font-bold text-slate-900">
                      Log de auditoria de acessos a dados de titulares
                    </h4>
                    <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] px-2 py-0 shrink-0">
                      Pendente
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Registrar quem acessou, alterou ou exportou dados pessoais, com data e hora,
                    para rastreabilidade completa das operações.
                  </p>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 pt-1">
                Lista de pendências da Fase 2 do programa de conformidade LGPD (planejamento). Os
                itens serão implementados em entregas futuras e marcados como concluídos aqui.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 1: DADOS DA EMPRESA */}
        <TabsContent value="geral" className="space-y-6">
          <form onSubmit={handleSaveCompany} className="space-y-6">
            <Card className="border-slate-200 shadow-sm">
              <CardHeader className="pb-3 border-b border-slate-100">
                <CardTitle className="text-sm font-semibold text-slate-900">
                  Identificação da Empresa (Single-Tenant)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Estes dados serão apresentados nos orçamentos, contratos e impressões do sistema.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Nome / Razão Social *
                  </Label>
                  <Input
                    value={companyForm.nome}
                    onChange={(e) => setCompanyForm({ ...companyForm, nome: e.target.value })}
                    required
                    className="h-9 text-xs font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">CNPJ</Label>
                  <Input
                    value={companyForm.cnpj}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, cnpj: formatCPFCNPJ(e.target.value) })
                    }
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Inscrição Estadual (IE)
                  </Label>
                  <Input
                    value={companyForm.ie}
                    onChange={(e) => setCompanyForm({ ...companyForm, ie: e.target.value })}
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label
                    className="text-xs font-semibold text-slate-700 flex items-center justify-between"
                    title="Código de tributação municipal (3 dígitos — opcional no padrão NFS-e Nacional / cTribMun). Se em branco ou padrão '001', é omitido no payload nacional para evitar rejeição E0313."
                  >
                    <span>Cód. Tributação Municipal (opcional)</span>
                  </Label>
                  <Input
                    maxLength={3}
                    value={companyForm.codigo_tributacao_municipal || ''}
                    onChange={(e) =>
                      setCompanyForm({
                        ...companyForm,
                        codigo_tributacao_municipal: e.target.value.replace(/\D/g, '').slice(0, 3),
                      })
                    }
                    placeholder="Opcional (ex: 001)"
                    title="Código de tributação municipal (opcional — se vazio ou '001' é omitido no padrão nacional)"
                    className="h-9 text-xs font-mono font-bold text-teal-800"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Telefone / WhatsApp
                  </Label>
                  <Input
                    value={companyForm.telefone}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, telefone: formatPhone(e.target.value) })
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    E-mail Principal de Contato
                  </Label>
                  <Input
                    type="email"
                    value={companyForm.email_contato}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, email_contato: e.target.value })
                    }
                    className="h-9 text-xs"
                  />
                </div>

                <div className="md:col-span-2 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="space-y-1">
                      <CepSmartInput
                        value={companyCep}
                        onChange={setCompanyCep}
                        onAddressResolved={(resolved: CepAddressResult) => {
                          const parts: string[] = []
                          if (resolved.logradouro) parts.push(resolved.logradouro)
                          if (resolved.bairro) parts.push(resolved.bairro)
                          if (resolved.cidade)
                            parts.push(
                              `${resolved.cidade}${resolved.uf ? ` - ${resolved.uf}` : ''}`,
                            )
                          if (resolved.cep) parts.push(`CEP ${resolved.cep}`)

                          const novoEnd = parts.join(', ')
                          setCompanyForm((prev) => ({
                            ...prev,
                            endereco: novoEnd || prev.endereco,
                            latitude: resolved.latitude ?? prev.latitude,
                            longitude: resolved.longitude ?? prev.longitude,
                          }))
                        }}
                        showStatusBanner={false}
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Endereço Comercial Completo
                      </Label>
                      <Input
                        value={companyForm.endereco}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, endereco: e.target.value })
                        }
                        placeholder="Rua, número, bairro, cidade, estado e CEP"
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* Bloco de Coordenadas da Sede (Apuração de Ponto) */}
                <div className="md:col-span-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-teal-700" />
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          Coordenadas da Sede / Escritório (Apuração de Ponto)
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Batidas registradas na sede da empresa serão identificadas automaticamente
                          pelo gestor.
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={triggerCompanyGeocoding}
                        disabled={fetchingCompanyGeo}
                        className="h-8 text-xs text-slate-700 border-slate-300"
                      >
                        {fetchingCompanyGeo ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1 text-teal-700" />
                        ) : (
                          <MapPin className="h-3 w-3 mr-1 text-teal-700" />
                        )}
                        Geocodificar
                      </Button>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleCaptureCompanyGps}
                        disabled={capturingCompanyGps}
                        className="h-8 text-xs text-teal-800 border-teal-300 hover:bg-teal-50 font-semibold"
                      >
                        {capturingCompanyGps ? (
                          <Loader2 className="h-3 w-3 animate-spin mr-1 text-teal-700" />
                        ) : (
                          <Navigation className="h-3 w-3 mr-1 text-teal-700" />
                        )}
                        Capturar GPS Atual
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-600">
                        Latitude da Sede
                      </Label>
                      <Input
                        type="number"
                        step="any"
                        value={companyForm.latitude != null ? companyForm.latitude : ''}
                        onChange={(e) =>
                          setCompanyForm({
                            ...companyForm,
                            latitude:
                              e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                          })
                        }
                        placeholder="Ex: -23.561684"
                        className="h-8 text-xs font-mono bg-white"
                      />
                    </div>

                    <div className="space-y-1">
                      <Label className="text-[11px] font-semibold text-slate-600">
                        Longitude da Sede
                      </Label>
                      <Input
                        type="number"
                        step="any"
                        value={companyForm.longitude != null ? companyForm.longitude : ''}
                        onChange={(e) =>
                          setCompanyForm({
                            ...companyForm,
                            longitude:
                              e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                          })
                        }
                        placeholder="Ex: -46.655981"
                        className="h-8 text-xs font-mono bg-white"
                      />
                    </div>
                  </div>

                  {companyForm.latitude != null && companyForm.longitude != null && (
                    <div className="text-[11px] text-teal-900 bg-teal-50 p-2 rounded border border-teal-200 flex items-center justify-between">
                      <span>
                        ✓ Coordenadas da sede configuradas:{' '}
                        <strong>
                          {companyForm.latitude.toFixed(6)}, {companyForm.longitude.toFixed(6)}
                        </strong>
                      </span>
                      <a
                        href={`https://www.google.com/maps?q=${companyForm.latitude},${companyForm.longitude}`}
                        target="_blank"
                        rel="noreferrer"
                        className="underline font-semibold hover:text-teal-950 ml-2"
                      >
                        Ver no Google Maps ↗
                      </a>
                    </div>
                  )}
                </div>

                {/* Gestão Completa de Departamentos da Empresa (Item 2) */}
                <div className="md:col-span-2 p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3.5 shadow-2xs">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-slate-200/80">
                    <div className="flex items-center gap-2.5">
                      <div className="h-8 w-8 rounded-lg bg-teal-100 flex items-center justify-center text-teal-800">
                        <Network className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                          Departamentos da Empresa
                          <Badge
                            variant="outline"
                            className="text-[10px] bg-white border-slate-300"
                          >
                            {departments.length} cadastrados
                          </Badge>
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Estrutura organizacional usada no DP/RH, apontamento de colaboradores e
                          faixas salariais.
                        </p>
                      </div>
                    </div>
                    {hasPermission('empresa', 'editar') && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleOpenCreateDept}
                        className="h-8 text-xs bg-teal-700 hover:bg-teal-800 text-white font-medium"
                      >
                        <Plus className="h-3.5 w-3.5 mr-1" /> Novo Departamento
                      </Button>
                    )}
                  </div>

                  {loadingDepartments ? (
                    <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                      Carregando departamentos...
                    </div>
                  ) : departments.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-400">
                      Nenhum departamento cadastrado.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {departments.map((dept) => {
                        const counts = departmentCounts[dept.id] || { employees: 0, positions: 0 }
                        const isOficial =
                          dept.nome.startsWith('Departamento ') ||
                          (['ADM', 'COM', 'OPER', 'TEC'].includes(dept.codigo || '') &&
                            ['#8b5cf6', '#10b981', '#0d9488', '#0284c7'].includes(dept.cor || '') &&
                            dept.nome.includes('Departamento'))
                        const hasLinks = counts.employees > 0 || counts.positions > 0

                        return (
                          <div
                            key={dept.id}
                            className="bg-white border border-slate-200 rounded-lg p-3 flex flex-col justify-between shadow-2xs hover:border-slate-300 transition-colors"
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <span
                                    className="h-3 w-3 rounded-full shrink-0 border border-black/10"
                                    style={{ backgroundColor: dept.cor || '#0d9488' }}
                                  />
                                  <span
                                    className="font-bold text-xs text-slate-900 truncate"
                                    title={dept.nome}
                                  >
                                    {dept.nome}
                                  </span>
                                </div>
                                <span
                                  className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase shrink-0 ${
                                    isOficial
                                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                      : 'bg-amber-100 text-amber-800 border border-amber-200'
                                  }`}
                                >
                                  {isOficial ? 'Oficial' : 'Legado'}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                {dept.codigo && (
                                  <span className="font-mono font-bold text-slate-700 bg-slate-100 px-1.5 py-0.2 rounded border border-slate-200 text-[10px]">
                                    {dept.codigo}
                                  </span>
                                )}
                                <span
                                  className="text-[10px] font-mono"
                                  style={{ color: dept.cor || '#0d9488' }}
                                >
                                  {dept.cor || '#0d9488'}
                                </span>
                              </div>

                              {dept.descricao && (
                                <p className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">
                                  {dept.descricao}
                                </p>
                              )}
                            </div>

                            <div className="pt-2.5 mt-2 border-t border-slate-100 flex items-center justify-between text-[11px]">
                              <div className="flex items-center gap-2 text-slate-600">
                                <span
                                  className="inline-flex items-center gap-0.5 font-medium"
                                  title={`${counts.employees} colaborador(es) vinculado(s)`}
                                >
                                  <UserCheck className="h-3 w-3 text-slate-500" />
                                  <span>{counts.employees}</span>
                                </span>
                                <span
                                  className="inline-flex items-center gap-0.5 font-medium"
                                  title={`${counts.positions} cargo(s) vinculado(s)`}
                                >
                                  <Briefcase className="h-3 w-3 text-slate-500" />
                                  <span>{counts.positions}</span>
                                </span>
                              </div>

                              {hasPermission('empresa', 'editar') && (
                                <div className="flex items-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className="h-6 w-6 text-slate-600 hover:text-teal-700"
                                    onClick={() => handleOpenEditDept(dept)}
                                    title="Editar departamento"
                                  >
                                    <Edit2 className="h-3 w-3" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    className={`h-6 w-6 ${
                                      hasLinks
                                        ? 'text-slate-300 hover:text-slate-400 cursor-not-allowed'
                                        : 'text-slate-400 hover:text-rose-600 hover:bg-rose-50'
                                    }`}
                                    onClick={() => handlePromptDeleteDept(dept)}
                                    title={
                                      hasLinks
                                        ? `Exclusão bloqueada: possui ${counts.employees} colaboradores e ${counts.positions} cargos vinculados`
                                        : 'Excluir departamento'
                                    }
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Tipo de Operação do Sistema (Preparação SaaS: Produtos / Serviços / Ambos) */}
                <div className="md:col-span-2 p-3.5 bg-teal-50/60 border border-teal-200 rounded-lg space-y-2">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-teal-950 flex items-center gap-1.5">
                      <Package className="h-4 w-4 text-teal-700" /> Tipo de Operação da Empresa
                      (Módulos Ativos)
                    </Label>
                    <Badge
                      variant="outline"
                      className="border-teal-300 text-teal-800 bg-white text-[10px]"
                    >
                      Configuração SaaS
                    </Badge>
                  </div>
                  <p className="text-[11px] text-teal-900 leading-relaxed">
                    Indica se a empresa trabalha exclusivamente com{' '}
                    <strong>venda de produtos físicos</strong>, somente com{' '}
                    <strong>prestação de serviços</strong> ou com <strong>ambos</strong>. Esta opção
                    adapta automaticamente as abas do cadastro e o menu lateral do sistema.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                    {[
                      {
                        value: 'Ambos',
                        label: 'Produtos & Serviços (Ambos)',
                        desc: 'Acesso completo às abas de Produtos e Serviços',
                      },
                      {
                        value: 'Produtos',
                        label: 'Apenas Produtos',
                        desc: 'Foco exclusivo em itens físicos, estoque e mercadorias',
                      },
                      {
                        value: 'Serviços',
                        label: 'Apenas Serviços',
                        desc: 'Foco exclusivo em prestação de serviços (sem estoque)',
                      },
                    ].map((opt) => {
                      const isSelected = companyForm.tipo_operacao === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() =>
                            setCompanyForm({
                              ...companyForm,
                              tipo_operacao: opt.value as 'Ambos' | 'Produtos' | 'Serviços',
                            })
                          }
                          className={`p-3 rounded-lg border text-left transition-all ${
                            isSelected
                              ? 'bg-teal-700 text-white border-teal-800 shadow-xs ring-2 ring-teal-500/30'
                              : 'bg-white hover:bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span
                              className={`text-xs font-bold ${isSelected ? 'text-white' : 'text-slate-900'}`}
                            >
                              {opt.label}
                            </span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-white" />}
                          </div>
                          <p
                            className={`text-[10px] leading-snug ${isSelected ? 'text-teal-100' : 'text-slate-500'}`}
                          >
                            {opt.desc}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Slogan / Especialidade da Empresa
                  </Label>
                  <Input
                    value={companyForm.slogan}
                    onChange={(e) => setCompanyForm({ ...companyForm, slogan: e.target.value })}
                    placeholder="Engenharia Elétrica, CFTV e Controle de Acesso"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Responsável Técnico & CREA
                  </Label>
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={companyForm.responsavel_tecnico}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, responsavel_tecnico: e.target.value })
                      }
                      placeholder="Nome do Responsável"
                      className="h-9 text-xs"
                    />
                    <Input
                      value={companyForm.crea_responsavel}
                      onChange={(e) =>
                        setCompanyForm({ ...companyForm, crea_responsavel: e.target.value })
                      }
                      placeholder="CREA-SP..."
                      className="h-9 text-xs font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Chave PIX Oficial</Label>
                  <Input
                    value={companyForm.chave_pix}
                    onChange={(e) => setCompanyForm({ ...companyForm, chave_pix: e.target.value })}
                    placeholder="CNPJ ou e-mail"
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Dados Bancários / Agência / Conta
                  </Label>
                  <Input
                    value={companyForm.dados_bancarios}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, dados_bancarios: e.target.value })
                    }
                    placeholder="Banco Santander Ag 3412 C/C..."
                    className="h-9 text-xs"
                  />
                </div>

                {/* Meios de Pagamento Disponíveis nas Propostas */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <CreditCard className="h-4 w-4 text-teal-700" /> Meios de Pagamento
                      Pré-configurados (Proposta)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Disponíveis para múltipla seleção nas propostas
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {companyForm.meios_pagamento_disponiveis.map((meio, idx) => (
                      <span
                        key={idx}
                        className="inline-flex items-center gap-1.5 bg-white border border-slate-300 text-slate-800 text-xs px-2.5 py-1 rounded-md shadow-2xs"
                      >
                        <span>{meio}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setCompanyForm((prev) => ({
                              ...prev,
                              meios_pagamento_disponiveis: prev.meios_pagamento_disponiveis.filter(
                                (_, i) => i !== idx,
                              ),
                            }))
                          }}
                          className="text-slate-400 hover:text-rose-600 ml-1"
                        >
                          &times;
                        </button>
                      </span>
                    ))}
                  </div>

                  <div className="flex gap-2 pt-1">
                    <Input
                      value={newMeioText}
                      onChange={(e) => setNewMeioText(e.target.value)}
                      placeholder="Adicionar novo meio de pagamento (ex: Cheque, TED, Depósito)..."
                      className="h-8 text-xs bg-white max-w-md"
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          if (newMeioText.trim()) {
                            setCompanyForm((prev) => ({
                              ...prev,
                              meios_pagamento_disponiveis: [
                                ...prev.meios_pagamento_disponiveis,
                                newMeioText.trim(),
                              ],
                            }))
                            setNewMeioText('')
                          }
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (newMeioText.trim()) {
                          setCompanyForm((prev) => ({
                            ...prev,
                            meios_pagamento_disponiveis: [
                              ...prev.meios_pagamento_disponiveis,
                              newMeioText.trim(),
                            ],
                          }))
                          setNewMeioText('')
                        }
                      }}
                      className="text-xs h-8"
                    >
                      + Adicionar Meio
                    </Button>
                  </div>
                </div>

                {/* Logo da Empresa para Documentos (Item 8) */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Building className="h-4 w-4 text-teal-700" /> Logotipo Oficial da Empresa
                      (Documentos & Propostas RD)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Asset oficial pré-configurado
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.logo_url}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, logo_url: e.target.value })
                        }
                        placeholder="Caminho do asset (/assets/logo-rd.png) ou URL externa"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCompanyForm({ ...companyForm, logo_url: rdLogoUrl })}
                          className="text-[11px] text-teal-700 hover:text-teal-900 font-semibold underline cursor-pointer"
                        >
                          Restaurar Logotipo Oficial RD Padrão
                        </button>
                      </div>
                    </div>
                    {/* Container com fundo branco arredondado para visualização fiel */}
                    <div className="h-16 w-28 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                      <img
                        src={resolveCompanyLogoUrl(companyForm.logo_url)}
                        alt="Logo RD Engenharia & Segurança"
                        className="max-h-full max-w-full object-contain"
                        onError={handleCompanyLogoError}
                      />
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    O logotipo oficial da RD Engenharia &amp; Segurança (circular com engrenagem,
                    raio e cadeado) aparece no cabeçalho executivo de todas as propostas comerciais,
                    orçamentos, contratos e na barra lateral de navegação do sistema.
                  </p>
                </div>

                {/* Assinatura Manuscrita Oficial da Empresa */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PenTool className="h-4 w-4 text-blue-800" /> Assinatura Manuscrita Oficial
                      (Propostas, Contratos & Ordens de Serviço)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Asset extraído com fundo transparente
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.assinatura_url}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, assinatura_url: e.target.value })
                        }
                        placeholder="Caminho do asset (/assinatura-rd.png) ou URL externa"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setCompanyForm({ ...companyForm, assinatura_url: rdAssinaturaUrl })
                          }
                          className="text-[11px] text-blue-700 hover:text-blue-900 font-semibold underline cursor-pointer"
                        >
                          Restaurar Assinatura Manuscrita Padrão
                        </button>
                        {/* Upload: abre o seletor de arquivos do sistema e grava a imagem escolhida (PNG/JPG) como data URL no campo assinatura_url */}
                        <SignatureUploadField
                          value={companyForm.assinatura_url}
                          onChange={(dataUrl) =>
                            setCompanyForm({ ...companyForm, assinatura_url: dataUrl })
                          }
                          buttonLabel="Subir arquivo…"
                          replaceLabel="Trocar assinatura"
                          allowClear
                          clearLabel="Ocultar assinatura"
                        />
                      </div>
                    </div>
                    {/* Container com fundo branco e linha pontilhada simulando a assinatura */}
                    <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex flex-col items-center justify-center shrink-0 overflow-hidden relative">
                      {companyForm.assinatura_url && companyForm.assinatura_url !== 'none' ? (
                        <>
                          <img
                            src={companyForm.assinatura_url || rdAssinaturaUrl}
                            alt="Assinatura Manuscrita Oficial RD"
                            className="max-h-11 max-w-full object-contain z-10 relative"
                            onError={(e) => {
                              ;(e.currentTarget as HTMLImageElement).src = rdAssinaturaUrl
                            }}
                          />
                          <div className="w-4/5 border-b border-slate-300 absolute bottom-2" />
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Sem assinatura</span>
                      )}
                    </div>
                  </div>
                  <p className="text-[10px] text-slate-500">
                    A assinatura manuscrita oficial é impressa com fundo transparente sobre a linha
                    do responsável no bloco de assinaturas das propostas comerciais e das ordens de
                    serviço.
                  </p>
                </div>

                {/* Assinatura Manuscrita do CONTADOR (Carta de Isenção — bloco NOBILIS) */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PenTool className="h-4 w-4 text-blue-800" /> Assinatura do Contador (Carta de
                      Isenção — NOBILIS)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      PNG com fundo transparente, alta resolução
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.assinatura_contador_url}
                        onChange={(e) =>
                          setCompanyForm({
                            ...companyForm,
                            assinatura_contador_url: e.target.value,
                          })
                        }
                        placeholder="Caminho do asset (/assinatura-contador.png) ou URL externa"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      {/* Upload: abre o seletor de arquivos do sistema e grava a imagem escolhida (PNG/JPG) como data URL no campo assinatura_contador_url */}
                      <SignatureUploadField
                        value={companyForm.assinatura_contador_url}
                        onChange={(dataUrl) =>
                          setCompanyForm({ ...companyForm, assinatura_contador_url: dataUrl })
                        }
                        buttonLabel="Subir arquivo…"
                        replaceLabel="Trocar assinatura"
                        allowClear
                        clearLabel="Ocultar assinatura"
                      />
                      <p className="text-[10px] text-slate-500">
                        Aparece sobre a linha do bloco NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES
                        MOREIRA CRC 1SP256327-O5 na Carta de Isenção (.docx). Vazio = usa a
                        assinatura padrão (/assinatura-contador.png); "none" = linha permanece sem
                        assinatura (nunca usa o carimbo da empresa).
                      </p>
                    </div>
                    <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex flex-col items-center justify-center shrink-0 overflow-hidden relative">
                      {companyForm.assinatura_contador_url &&
                      companyForm.assinatura_contador_url !== 'none' ? (
                        <>
                          <img
                            src={companyForm.assinatura_contador_url}
                            alt="Assinatura do Contador"
                            className="max-h-11 max-w-full object-contain z-10 relative"
                          />
                          <div className="w-4/5 border-b border-slate-300 absolute bottom-2" />
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Sem assinatura</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Carimbo da CONTABILIDADE (Carta de Isenção — NOBILIS, v0.0.707) */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <PenTool className="h-4 w-4 text-blue-800" /> Carimbo da Contabilidade (Carta
                      de Isenção — NOBILIS)
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Print/foto do celular é aceito — convertido para PNG com fundo transparente
                    </span>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                    <div className="flex-1 w-full space-y-1">
                      <Input
                        value={companyForm.carimbo_contabilidade_url}
                        onChange={(e) =>
                          setCompanyForm({
                            ...companyForm,
                            carimbo_contabilidade_url: e.target.value,
                          })
                        }
                        placeholder="Caminho do asset ou URL externa (opcional)"
                        className="h-9 text-xs flex-1 bg-white"
                      />
                      {/* Mesmo mecanismo dos campos de assinatura: seletor de arquivos +
                          conversão JPEG/WebP→PNG com fundo branco transparente */}
                      <SignatureUploadField
                        value={companyForm.carimbo_contabilidade_url}
                        onChange={(dataUrl) =>
                          setCompanyForm({ ...companyForm, carimbo_contabilidade_url: dataUrl })
                        }
                        buttonLabel="Subir carimbo…"
                        replaceLabel="Trocar carimbo"
                        allowClear
                        clearLabel="Remover carimbo"
                      />
                      <p className="text-[10px] text-slate-500">
                        Aparece SOBRE a linha do contador na Carta de Isenção (.docx), entre o
                        rodapé NOBILIS e o texto NOBILIS ASSESSORIA CONTÁBIL / ALEXANDRE GOMES
                        MOREIRA CRC 1SP256327-O5. Vazio = carta sai só com o texto (sem carimbo).
                      </p>
                    </div>
                    <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex flex-col items-center justify-center shrink-0 overflow-hidden relative">
                      {companyForm.carimbo_contabilidade_url &&
                      companyForm.carimbo_contabilidade_url !== 'none' ? (
                        <>
                          <img
                            src={companyForm.carimbo_contabilidade_url}
                            alt="Carimbo da Contabilidade"
                            className="max-h-11 max-w-full object-contain z-10 relative"
                          />
                          <div className="w-4/5 border-b border-slate-300 absolute bottom-2" />
                        </>
                      ) : (
                        <span className="text-[10px] text-slate-400 italic">Sem carimbo</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Dados da EMPRESA PARCEIRA (Coberturas — v0.0.711) */}
                <div className="md:col-span-2 space-y-2.5 p-3.5 bg-slate-50 rounded-lg border border-slate-200 shadow-xs">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                      <Building2 className="h-4 w-4 text-blue-800" /> Empresa Parceira — layouts de
                      Cobertura
                    </Label>
                    <span className="text-[10px] text-slate-500">
                      Dados que entram nos .docx gerados no modal de Coberturas
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Nome / Razão Social da parceira
                      </Label>
                      <Input
                        value={companyForm.parceiro_nome}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, parceiro_nome: e.target.value })
                        }
                        placeholder="Ex.: PROTEGE SEGURANÇA ELETRÔNICA LTDA"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Endereço do parceiro
                      </Label>
                      <Input
                        value={companyForm.parceiro_endereco}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, parceiro_endereco: e.target.value })
                        }
                        placeholder="Ex.: Rua Exemplo, 123 - Bairro, Cidade - UF"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        CNPJ do parceiro
                      </Label>
                      <Input
                        value={companyForm.parceiro_cnpj}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, parceiro_cnpj: e.target.value })
                        }
                        placeholder="Ex.: 12.345.678/0001-90"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Nome do contato
                      </Label>
                      <Input
                        value={companyForm.parceiro_contato_nome}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, parceiro_contato_nome: e.target.value })
                        }
                        placeholder="Ex.: João da Silva"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Contato (telefone/e-mail)
                      </Label>
                      <Input
                        value={companyForm.parceiro_contato_info}
                        onChange={(e) =>
                          setCompanyForm({ ...companyForm, parceiro_contato_info: e.target.value })
                        }
                        placeholder="Ex.: (11) 91234-5678 · joao@parceiro.com.br"
                        className="h-9 text-xs bg-white"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Assinatura do parceiro
                      </Label>
                      <SignatureUploadField
                        value={companyForm.parceiro_assinatura_url}
                        onChange={(dataUrl) =>
                          setCompanyForm({ ...companyForm, parceiro_assinatura_url: dataUrl })
                        }
                        buttonLabel="Subir assinatura…"
                        replaceLabel="Trocar assinatura"
                        allowClear
                        clearLabel="Remover assinatura"
                      />
                      <p className="text-[10px] text-slate-500">
                        Print/foto é aceito — convertido para PNG com fundo transparente. Vazio = o
                        layout sai sem assinatura embutida.
                      </p>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-700">
                        Logomarca do parceiro
                      </Label>
                      <SignatureUploadField
                        value={companyForm.parceiro_logomarca_url}
                        onChange={(dataUrl) =>
                          setCompanyForm({ ...companyForm, parceiro_logomarca_url: dataUrl })
                        }
                        buttonLabel="Subir logomarca…"
                        replaceLabel="Trocar logomarca"
                        allowClear
                        clearLabel="Remover logomarca"
                      />
                      <p className="text-[10px] text-slate-500">
                        Aparece no cabeçalho do layout. Vazio = o layout sai sem logomarca embutida.
                      </p>
                    </div>
                  </div>
                  {(companyForm.parceiro_assinatura_url || companyForm.parceiro_logomarca_url) &&
                    companyForm.parceiro_assinatura_url !== 'none' &&
                    companyForm.parceiro_logomarca_url !== 'none' && (
                      <div className="flex gap-3 pt-1">
                        {companyForm.parceiro_assinatura_url &&
                          companyForm.parceiro_assinatura_url !== 'none' && (
                            <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex items-center justify-center overflow-hidden">
                              <img
                                src={companyForm.parceiro_assinatura_url}
                                alt="Assinatura do parceiro"
                                className="max-h-11 max-w-full object-contain"
                              />
                            </div>
                          )}
                        {companyForm.parceiro_logomarca_url &&
                          companyForm.parceiro_logomarca_url !== 'none' && (
                            <div className="h-16 w-40 bg-white rounded-lg border border-slate-200 shadow-xs p-1.5 flex items-center justify-center overflow-hidden">
                              <img
                                src={companyForm.parceiro_logomarca_url}
                                alt="Logomarca do parceiro"
                                className="max-h-11 max-w-full object-contain"
                              />
                            </div>
                          )}
                      </div>
                    )}
                </div>

                {/* Textos Padrão Configuráveis (Item 1) */}
                <div className="md:col-span-2 space-y-1.5 pt-2 border-t">
                  <Label className="text-xs font-bold text-blue-950 uppercase">
                    Textos Padrão para Propostas e Contratos RD (Item 1)
                  </Label>
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Condições Padrão de Garantia
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_garantia}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_garantia: e.target.value })
                    }
                    placeholder="Garantia de 12 meses..."
                    className="text-xs min-h-[60px]"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Formas Padrão de Pagamento
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_pagamento}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_pagamento: e.target.value })
                    }
                    placeholder="Sinal de 50% e 2 parcelas..."
                    className="text-xs min-h-[60px]"
                  />
                </div>

                <div className="md:col-span-2 space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Observações Gerais (Diárias R$ 650, Km R$ 1,51 etc)
                  </Label>
                  <Textarea
                    value={companyForm.texto_padrao_observacoes}
                    onChange={(e) =>
                      setCompanyForm({ ...companyForm, texto_padrao_observacoes: e.target.value })
                    }
                    placeholder="Condições de fornecimento, infraestrutura, diária de equipe..."
                    className="text-xs min-h-[80px]"
                  />
                </div>
                <div className="md:col-span-2">
                  <ParceiroPerfisCard />
                </div>
              </CardContent>
            </Card>

            <div className="flex justify-end">
              <Button
                type="submit"
                disabled={savingCompany}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {savingCompany ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                )}
                Salvar Dados da Empresa
              </Button>
            </div>
          </form>
        </TabsContent>

        {/* TAB 2: USUÁRIOS E PERMISSÕES */}
        <TabsContent value="usuarios" className="space-y-6">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Membros da Equipe</h3>
              <p className="text-xs text-slate-500">
                Cadastre novos operadores, administradores ou consultores com níveis de acesso
                granulares.
              </p>
            </div>
            {hasPermission('usuarios', 'create') && (
              <Button
                size="sm"
                onClick={handleOpenCreateUser}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Adicionar Usuário
              </Button>
            )}
          </div>

          <Card className="border-slate-200 shadow-sm">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Nome</th>
                      <th className="px-4 py-3">E-mail</th>
                      <th className="px-4 py-3">Funcionário Vinculado</th>
                      <th className="px-4 py-3 text-center">Nível de Acesso</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {users.map((u) => {
                      const linkedEmp =
                        employeesList.find((e) => e.user === u.id) ||
                        employeesList.find(
                          (e) =>
                            e.email && u.email && e.email.toLowerCase() === u.email.toLowerCase(),
                        )
                      return (
                        <tr key={u.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="px-4 py-3.5 font-medium text-slate-900">
                            {u.name || 'Sem nome'}
                            {u.id === currentUser?.id && (
                              <span className="text-[10px] text-teal-700 ml-2 font-normal">
                                (Você)
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-slate-600 font-mono">{u.email}</td>
                          <td className="px-4 py-3.5 text-slate-700">
                            {linkedEmp ? (
                              <span className="inline-flex items-center gap-1 font-medium text-teal-900 bg-teal-50 border border-teal-200 px-2 py-0.5 rounded text-[11px]">
                                {linkedEmp.nome} {linkedEmp.cargo ? `(${linkedEmp.cargo})` : ''}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Sem vínculo</span>
                            )}
                          </td>
                          <td className="px-4 py-3.5 text-center">{getRoleBadge(u)}</td>
                          <td className="px-4 py-3.5 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleSendResetEmail(u.email)}
                              title="Enviar e-mail para redefinição de senha"
                              className="h-7 text-xs text-slate-500 hover:text-slate-800"
                            >
                              <KeyRound className="h-3 w-3 mr-1" /> Resetar Senha
                            </Button>
                            {hasPermission('usuarios', 'update') && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleOpenEditUser(u)}
                                title="Editar Usuário e Permissões"
                                className="h-8 w-8 text-slate-600 hover:text-teal-700"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                            {hasPermission('usuarios', 'delete') && u.id !== currentUser?.id && (
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => {
                                  setUserToDelete(u)
                                  setDeleteUserDialogOpen(true)
                                }}
                                title="Excluir Usuário"
                                className="h-8 w-8 text-rose-600 hover:text-rose-800 hover:bg-rose-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: CONFIGURAÇÃO FISCAL (REUSO DO COMPONENTE FISCAL) */}
        <TabsContent value="fiscal" className="space-y-6">
          <FiscalModule />
        </TabsContent>

        {/* TAB 4: E-MAIL (SMTP) */}
        <TabsContent value="smtp" className="space-y-6">
          <EmailSmtpSettingsCard isAdminOrGestor={isAdmin || isGestor} />
        </TabsContent>
      </Tabs>

      {/* Modal de Criação / Edição de Departamento (Item 2) */}
      <Dialog open={deptModalOpen} onOpenChange={setDeptModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveDept}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Network className="h-5 w-5 text-teal-700" />
                {editingDept ? `Editar Departamento: ${editingDept.nome}` : 'Novo Departamento'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Cadastre o nome, código mnemônico e a cor de identificação do departamento para uso
                nos cadastros de colaboradores e relatórios.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3.5 py-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Nome do Departamento *
                </Label>
                <Input
                  value={deptForm.nome}
                  onChange={(e) => setDeptForm({ ...deptForm, nome: e.target.value })}
                  placeholder="Ex: Departamento Comercial"
                  required
                  className="h-8 text-xs font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Código</Label>
                  <Input
                    value={deptForm.codigo}
                    onChange={(e) =>
                      setDeptForm({ ...deptForm, codigo: e.target.value.toUpperCase() })
                    }
                    placeholder="Ex: COM, ADM, OPER"
                    maxLength={10}
                    className="h-8 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Cor de Identificação
                  </Label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={deptForm.cor}
                      onChange={(e) => setDeptForm({ ...deptForm, cor: e.target.value })}
                      className="h-8 w-10 p-0 border border-slate-300 rounded cursor-pointer bg-white"
                    />
                    <Input
                      value={deptForm.cor}
                      onChange={(e) => setDeptForm({ ...deptForm, cor: e.target.value })}
                      placeholder="#0d9488"
                      className="h-8 text-xs font-mono flex-1"
                    />
                  </div>
                </div>
              </div>

              {/* Cores sugeridas padrão */}
              <div className="space-y-1">
                <span className="text-[10px] font-medium text-slate-500">Paleta sugerida:</span>
                <div className="flex items-center gap-1.5">
                  {[
                    { label: 'Administrativo', color: '#8b5cf6' },
                    { label: 'Comercial', color: '#10b981' },
                    { label: 'Operacional', color: '#0d9488' },
                    { label: 'Técnico', color: '#0284c7' },
                    { label: 'Diretoria', color: '#f59e0b' },
                    { label: 'Financeiro', color: '#ec4899' },
                  ].map((preset) => (
                    <button
                      key={preset.color}
                      type="button"
                      onClick={() => setDeptForm({ ...deptForm, cor: preset.color })}
                      className="h-5 w-5 rounded-full border border-black/15 shadow-2xs hover:scale-110 transition-transform"
                      style={{ backgroundColor: preset.color }}
                      title={`${preset.label} (${preset.color})`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Descrição / Escopo</Label>
                <Textarea
                  value={deptForm.descricao}
                  onChange={(e) => setDeptForm({ ...deptForm, descricao: e.target.value })}
                  placeholder="Finalidade e atribuições deste departamento..."
                  className="text-xs min-h-[60px]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="dept-ativo"
                  checked={deptForm.ativo}
                  onCheckedChange={(checked) =>
                    setDeptForm({ ...deptForm, ativo: Boolean(checked) })
                  }
                />
                <Label
                  htmlFor="dept-ativo"
                  className="text-xs text-slate-700 font-medium cursor-pointer"
                >
                  Departamento ativo para seleção
                </Label>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeptModalOpen(false)}
                disabled={savingDept}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingDept}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-medium"
              >
                {savingDept ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Save className="mr-1.5 h-3.5 w-3.5" />
                )}
                {editingDept ? 'Salvar Alterações' : 'Criar Departamento'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Modal de Confirmação de Exclusão de Departamento (Item 2 - Bloqueio com Aviso) */}
      <Dialog open={deleteDeptModalOpen} onOpenChange={setDeleteDeptModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-700 flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-rose-600" />
              Excluir Departamento
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Verificação de integridade e vínculos na base de dados.
            </DialogDescription>
          </DialogHeader>

          {deptToDelete &&
            (() => {
              const counts = departmentCounts[deptToDelete.id] || { employees: 0, positions: 0 }
              const hasLinks = counts.employees > 0 || counts.positions > 0

              return (
                <div className="space-y-3 py-2 text-xs">
                  {hasLinks ? (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900 space-y-2">
                      <div className="flex items-center gap-2 font-bold text-amber-950">
                        <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
                        Exclusão Bloqueada — Vínculos Ativos
                      </div>
                      <p className="text-slate-700 leading-relaxed text-[11px]">
                        O departamento <strong>"{deptToDelete.nome}"</strong> não pode ser excluído
                        porque está associado a registros em uso no sistema:
                      </p>
                      <ul className="list-disc pl-5 space-y-1 font-semibold text-slate-800 text-[11px]">
                        {counts.employees > 0 && (
                          <li>{counts.employees} colaborador(es) alocado(s) neste departamento</li>
                        )}
                        {counts.positions > 0 && (
                          <li>
                            {counts.positions} cargo(s) vinculado(s) à estrutura deste departamento
                          </li>
                        )}
                      </ul>
                      <p className="text-[11px] text-slate-600 pt-1 border-t border-amber-200">
                        Para remover este departamento, transfira previamente os colaboradores e
                        cargos para outro departamento na área de DP/RH.
                      </p>
                    </div>
                  ) : (
                    <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-slate-700 space-y-2">
                      <p>
                        Tem certeza que deseja excluir o departamento{' '}
                        <strong>"{deptToDelete.nome}"</strong>?
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Nenhum colaborador ou cargo está vinculado a este registro no momento.
                      </p>
                    </div>
                  )}

                  <DialogFooter className="gap-2 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setDeleteDeptModalOpen(false)
                        setDeptToDelete(null)
                      }}
                      disabled={deletingDept}
                      className="text-xs"
                    >
                      {hasLinks ? 'Entendido / Fechar' : 'Cancelar'}
                    </Button>
                    {!hasLinks && (
                      <Button
                        type="button"
                        size="sm"
                        onClick={handleConfirmDeleteDept}
                        disabled={deletingDept}
                        className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
                      >
                        {deletingDept ? (
                          <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                        )}
                        Confirmar Exclusão
                      </Button>
                    )}
                  </DialogFooter>
                </div>
              )
            })()}
        </DialogContent>
      </Dialog>

      {/* User Create/Edit Dialog com Matriz de Permissões e Multi-Perfis */}
      <Dialog open={userModalOpen} onOpenChange={setUserModalOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <form onSubmit={handleSaveUser}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900">
                {editingUser
                  ? `Editar Usuário: ${editingUser.name || editingUser.email}`
                  : 'Cadastrar Novo Membro'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Configure os níveis de acesso, perfis múltiplos acumuláveis (Técnico, Consultor,
                etc.) e a matriz detalhada de permissões (5 ações por recurso).
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-5 py-3">
              {/* Informações Básicas */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
                  <Input
                    value={userFormData.name}
                    onChange={(e) => setUserFormData({ ...userFormData, name: e.target.value })}
                    placeholder="Ex: Carlos Eduardo"
                    required
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">E-mail de Acesso *</Label>
                  <Input
                    type="email"
                    value={userFormData.email}
                    onChange={(e) => setUserFormData({ ...userFormData, email: e.target.value })}
                    placeholder="carlos@rd-engseg.com"
                    required
                    className="h-8 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Vínculo com Funcionário
                  </Label>
                  <select
                    value={userFormData.employeeId}
                    onChange={(e) =>
                      setUserFormData({ ...userFormData, employeeId: e.target.value })
                    }
                    className="w-full h-8 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-teal-500"
                  >
                    <option value="">Nenhum (somente usuário do sistema)</option>
                    {employeesList.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nome} {emp.cargo ? `— ${emp.cargo}` : ''}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10px] text-slate-500">
                    Necessário para o perfil Funcionário ("só o próprio cadastro").
                  </p>
                </div>

                {!editingUser ? (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">Senha Inicial</Label>
                    <Input
                      type="password"
                      value={userFormData.password}
                      onChange={(e) =>
                        setUserFormData({ ...userFormData, password: e.target.value })
                      }
                      placeholder="Mínimo 8 caracteres"
                      className="h-8 text-xs"
                    />
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Redefinição de Senha
                    </Label>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSendResetEmail(userFormData.email)}
                      className="h-8 w-full text-xs text-slate-600"
                    >
                      <KeyRound className="h-3 w-3 mr-1 text-slate-500" /> Enviar Link de Senha
                    </Button>
                  </div>
                )}
              </div>

              {/* Seção 1: Nível Hierárquico Principal */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div className="flex items-center justify-between">
                  <div>
                    <Label className="text-xs font-bold text-slate-900 uppercase">
                      1. Nível de Acesso Hierárquico Principal
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Define a base hierárquica e pré-carrega as permissões recomendadas.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-1.5 pt-1">
                  {ACCESS_LEVELS_LIST.map((lvl) => {
                    const isSelected = userFormData.nivelAcesso === lvl
                    return (
                      <button
                        type="button"
                        key={lvl}
                        onClick={() => {
                          const basePerms =
                            DEFAULT_PERMISSIONS_BY_LEVEL[lvl] ||
                            DEFAULT_PERMISSIONS_BY_LEVEL['Operacional']
                          const newRoles = userFormData.roles.includes(lvl)
                            ? userFormData.roles
                            : [...userFormData.roles, lvl]

                          setUserFormData({
                            ...userFormData,
                            nivelAcesso: lvl,
                            roles: newRoles,
                            permissions: JSON.parse(JSON.stringify(basePerms)),
                          })
                        }}
                        className={`px-2 py-1.5 rounded-md text-xs font-medium text-center border transition-all ${
                          isSelected
                            ? 'bg-teal-700 text-white border-teal-800 shadow-xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        {lvl}
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Seção 2: Perfis / Tipos Marcáveis (Múltipla Escolha) */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <div>
                  <Label className="text-xs font-bold text-slate-900 uppercase">
                    2. Perfis / Atribuições Acumuladas (Multi-Perfil)
                  </Label>
                  <p className="text-[11px] text-slate-500">
                    O usuário pode ter mais de um perfil assinalado (ex: Administrador + Técnico +
                    Consultor Comercial para executar OS e ser responsável por propostas).
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                  {ACCESS_LEVELS_LIST.map((profile) => {
                    const checked = userFormData.roles.includes(profile)
                    return (
                      <label
                        key={profile}
                        className={`flex items-center gap-2 p-2 rounded-md border text-xs cursor-pointer select-none transition-colors ${
                          checked
                            ? 'bg-amber-50 border-amber-300 text-amber-950 font-medium'
                            : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        <Checkbox
                          checked={checked}
                          onCheckedChange={(c) => {
                            if (c) {
                              setUserFormData({
                                ...userFormData,
                                roles: [...userFormData.roles, profile],
                              })
                            } else {
                              // Não permite desmarcar se for o único perfil
                              const filtered = userFormData.roles.filter((r) => r !== profile)
                              if (filtered.length > 0) {
                                setUserFormData({
                                  ...userFormData,
                                  roles: filtered,
                                })
                              }
                            }
                          }}
                        />
                        <span>{profile}</span>
                      </label>
                    )
                  })}
                </div>
              </div>

              {/* Seção 3: Permissões em Botões por Recurso e Matriz Detalhada */}
              <div className="p-3 bg-white border border-slate-200 rounded-lg space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <Label className="text-xs font-bold text-slate-900 uppercase">
                      3. Itens do Sistema &amp; Opções de Acesso
                    </Label>
                    <p className="text-[11px] text-slate-500">
                      Selecione um recurso abaixo pelos botões para ajuste rápido, ou configure a
                      matriz completa com as 5 ações (Consultar, Incluir, Editar, Alterar Status,
                      Excluir).
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 text-xs">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] border-slate-300"
                      onClick={() => {
                        const newPerms: PermissionsMatrix = {}
                        SYSTEM_MODULES.forEach((m) => {
                          newPerms[m.id] = {
                            consultar: true,
                            incluir: true,
                            editar: true,
                            alterar_status: true,
                            excluir: true,
                          }
                        })
                        setUserFormData({ ...userFormData, permissions: newPerms })
                      }}
                    >
                      Marcar Tudo
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] border-slate-300"
                      onClick={() => {
                        const newPerms: PermissionsMatrix = {}
                        SYSTEM_MODULES.forEach((m) => {
                          newPerms[m.id] = {
                            consultar: true,
                            incluir: false,
                            editar: false,
                            alterar_status: false,
                            excluir: false,
                          }
                        })
                        setUserFormData({ ...userFormData, permissions: newPerms })
                      }}
                    >
                      Somente Leitura
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] border-slate-300 text-rose-700 hover:text-rose-800"
                      onClick={() => {
                        const newPerms: PermissionsMatrix = {}
                        SYSTEM_MODULES.forEach((m) => {
                          newPerms[m.id] = {
                            consultar: false,
                            incluir: false,
                            editar: false,
                            alterar_status: false,
                            excluir: false,
                          }
                        })
                        setUserFormData({ ...userFormData, permissions: newPerms })
                      }}
                    >
                      Desmarcar Tudo
                    </Button>
                  </div>
                </div>

                {/* Seletor em forma de Botões dos Itens do Sistema */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-teal-700" />
                    <span>
                      Recursos do Sistema (Clique para inspecionar e alternar ações rápidas):
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {SYSTEM_MODULES.map((mod) => {
                      const modPerm = userFormData.permissions?.[mod.id]
                      const hasAny =
                        modPerm?.consultar ||
                        modPerm?.incluir ||
                        modPerm?.editar ||
                        modPerm?.alterar_status ||
                        modPerm?.excluir
                      const isSelected = selectedModuleKey === mod.id

                      return (
                        <button
                          key={mod.id}
                          type="button"
                          onClick={() => setSelectedModuleKey(mod.id)}
                          className={`px-2.5 py-1 text-xs rounded-md font-medium border flex items-center gap-1.5 transition-all ${
                            isSelected
                              ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                              : hasAny
                                ? 'bg-teal-50 text-teal-800 border-teal-300 hover:bg-teal-100'
                                : 'bg-slate-100 text-slate-400 border-slate-200 line-through'
                          }`}
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              hasAny ? 'bg-teal-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>{mod.label}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Card de Ações Rápidas para o Recurso Ativo */}
                {selectedModuleKey && (
                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-md">
                    {(() => {
                      const activeMod = SYSTEM_MODULES.find((m) => m.id === selectedModuleKey)
                      if (!activeMod) return null
                      const curPerm = userFormData.permissions?.[activeMod.id] || {
                        consultar: false,
                        incluir: false,
                        editar: false,
                        alterar_status: false,
                        excluir: false,
                      }

                      const toggleAction = (actionKey: keyof ModulePermissionActions) => {
                        const updated = {
                          ...userFormData.permissions,
                          [activeMod.id]: {
                            ...curPerm,
                            [actionKey]: !curPerm[actionKey],
                          },
                        }
                        setUserFormData({ ...userFormData, permissions: updated })
                      }

                      return (
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                          <div>
                            <span className="text-xs font-bold text-slate-800">
                              Recurso: {activeMod.label}
                            </span>
                            <p className="text-[11px] text-slate-500">
                              Marque individualmente as 5 opções de acesso permitidas neste recurso:
                            </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <Checkbox
                                checked={!!curPerm.consultar}
                                onCheckedChange={() => toggleAction('consultar')}
                              />
                              <span>Consultar</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <Checkbox
                                checked={!!curPerm.incluir}
                                onCheckedChange={() => toggleAction('incluir')}
                              />
                              <span>Incluir</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <Checkbox
                                checked={!!curPerm.editar}
                                onCheckedChange={() => toggleAction('editar')}
                              />
                              <span>Editar</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <Checkbox
                                checked={!!curPerm.alterar_status}
                                onCheckedChange={() => toggleAction('alterar_status')}
                              />
                              <span>Alterar Status</span>
                            </label>
                            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                              <Checkbox
                                checked={!!curPerm.excluir}
                                onCheckedChange={() => toggleAction('excluir')}
                              />
                              <span>Excluir</span>
                            </label>

                            {/* Destaque para restrição exclusiva do Dashboard */}
                            {activeMod.id === 'dashboard' && (
                              <div className="flex items-center gap-1.5 text-xs text-amber-900 bg-amber-50 px-2.5 py-1 rounded border border-amber-300 font-medium">
                                <span>
                                  🔒 Somente Gestores e Administradores possuem acesso ao Dashboard
                                </span>
                              </div>
                            )}

                            {/* Botão de permissão especial "Movimentar Estoque" quando o módulo for Estoque */}
                            {activeMod.id === 'estoque' && (
                              <label className="flex items-center gap-1.5 text-xs text-amber-900 bg-amber-50 px-2 py-1 rounded border border-amber-300 font-semibold cursor-pointer">
                                <Checkbox
                                  checked={!!curPerm.movimentar_estoque}
                                  onCheckedChange={() => toggleAction('movimentar_estoque')}
                                />
                                <span>Movimentar Estoque (Transferir / Atender)</span>
                              </label>
                            )}

                            {/* Botão de permissão especial "Gerenciar DP / RH" */}
                            {(activeMod.id === 'dprh' || activeMod.id === 'funcionarios') && (
                              <label className="flex items-center gap-1.5 text-xs text-teal-900 bg-teal-50 px-2 py-1 rounded border border-teal-300 font-semibold cursor-pointer">
                                <Checkbox
                                  checked={!!curPerm.gerenciar_dprh}
                                  onCheckedChange={() => toggleAction('gerenciar_dprh')}
                                />
                                <span>Gerenciar DP / RH (Dados Sensíveis & Demissões)</span>
                              </label>
                            )}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                )}

                {/* Tabela Matriz Completa */}
                <div className="overflow-x-auto border border-slate-200 rounded-md">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-2">Recurso / Módulo</th>
                        <th className="px-2 py-2 text-center w-24">Consultar</th>
                        <th className="px-2 py-2 text-center w-24">Incluir</th>
                        <th className="px-2 py-2 text-center w-24">Editar</th>
                        <th className="px-2 py-2 text-center w-28">Alterar Status</th>
                        <th className="px-2 py-2 text-center w-24">Excluir</th>
                        <th className="px-2 py-2 text-center w-20">Linha</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {SYSTEM_MODULES.map((mod) => {
                        const currentModPerms: ModulePermissionActions = userFormData.permissions?.[
                          mod.id
                        ] || {
                          consultar: false,
                          incluir: false,
                          editar: false,
                          alterar_status: false,
                          excluir: false,
                          movimentar_estoque: false,
                        }

                        const toggleAction = (actionKey: keyof ModulePermissionActions) => {
                          const updated = {
                            ...userFormData.permissions,
                            [mod.id]: {
                              ...currentModPerms,
                              [actionKey]: !currentModPerms[actionKey],
                            },
                          }
                          setUserFormData({ ...userFormData, permissions: updated })
                        }

                        const allRowChecked =
                          currentModPerms.consultar &&
                          currentModPerms.incluir &&
                          currentModPerms.editar &&
                          currentModPerms.alterar_status &&
                          currentModPerms.excluir

                        const toggleAllRow = () => {
                          const val = !allRowChecked
                          const updated = {
                            ...userFormData.permissions,
                            [mod.id]: {
                              consultar: val,
                              incluir: val,
                              editar: val,
                              alterar_status: val,
                              excluir: val,
                            },
                          }
                          setUserFormData({ ...userFormData, permissions: updated })
                        }

                        const isHighlighted = selectedModuleKey === mod.id

                        return (
                          <tr
                            key={mod.id}
                            onClick={() => setSelectedModuleKey(mod.id)}
                            className={`cursor-pointer transition-colors ${
                              isHighlighted ? 'bg-teal-50/70 font-semibold' : 'hover:bg-slate-50/70'
                            }`}
                          >
                            <td className="px-3 py-2 text-slate-800">
                              <div className="flex flex-col">
                                <span className="flex items-center gap-1.5 font-medium">
                                  {isHighlighted && (
                                    <span className="h-1.5 w-1.5 rounded-full bg-teal-600 shrink-0" />
                                  )}
                                  {mod.label}
                                </span>
                                {mod.id === 'dashboard' && (
                                  <span className="text-[10px] text-amber-700 font-normal">
                                    Restrito: Administrador e Gestor
                                  </span>
                                )}
                                {mod.id === 'fornecedores' && (
                                  <span className="text-[10px] text-slate-500 font-normal">
                                    Independente de Produtos e Serviços
                                  </span>
                                )}
                                {mod.id === 'frota' && (
                                  <span className="text-[10px] text-slate-500 font-normal">
                                    Independente de Estoque Central
                                  </span>
                                )}
                                {mod.id === 'estoque' && (
                                  <div
                                    className="mt-1 flex items-center gap-1 text-[10px]"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <label className="inline-flex items-center gap-1 bg-amber-50 text-amber-900 border border-amber-300 px-1.5 py-0.5 rounded cursor-pointer font-semibold">
                                      <Checkbox
                                        checked={!!currentModPerms.movimentar_estoque}
                                        onCheckedChange={() => toggleAction('movimentar_estoque')}
                                        className="h-3 w-3"
                                      />
                                      <span>Movimentar Estoque (Transferir)</span>
                                    </label>
                                  </div>
                                )}
                                {(mod.id === 'dprh' || mod.id === 'funcionarios') && (
                                  <div
                                    className="mt-1 flex items-center gap-1 text-[10px]"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <label className="inline-flex items-center gap-1 bg-teal-50 text-teal-900 border border-teal-300 px-1.5 py-0.5 rounded cursor-pointer font-semibold">
                                      <Checkbox
                                        checked={!!currentModPerms.gerenciar_dprh}
                                        onCheckedChange={() => toggleAction('gerenciar_dprh')}
                                        className="h-3 w-3"
                                      />
                                      <span>Gerenciar DP/RH</span>
                                    </label>
                                  </div>
                                )}
                              </div>
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={!!currentModPerms.consultar}
                                onCheckedChange={() => toggleAction('consultar')}
                              />
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={!!currentModPerms.incluir}
                                onCheckedChange={() => toggleAction('incluir')}
                              />
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={!!currentModPerms.editar}
                                onCheckedChange={() => toggleAction('editar')}
                              />
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={!!currentModPerms.alterar_status}
                                onCheckedChange={() => toggleAction('alterar_status')}
                              />
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={!!currentModPerms.excluir}
                                onCheckedChange={() => toggleAction('excluir')}
                              />
                            </td>
                            <td
                              className="px-2 py-2 text-center"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={toggleAllRow}
                                className="text-[10px] text-slate-500 hover:text-teal-700 underline"
                              >
                                {allRowChecked ? 'Nenhum' : 'Todos'}
                              </button>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2">
              <Button type="button" variant="outline" onClick={() => setUserModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submittingUser}
                className="bg-teal-700 hover:bg-teal-800 text-white font-semibold text-xs"
              >
                {submittingUser ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                Salvar Usuário & Permissões
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete User Confirmation Dialog */}
      <Dialog open={deleteUserDialogOpen} onOpenChange={setDeleteUserDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Confirmar Exclusão de Usuário
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Tem certeza de que deseja remover o usuário{' '}
              <strong className="text-slate-800">
                {userToDelete?.name || userToDelete?.email}
              </strong>
              ? Esta ação revogará imediatamente o acesso ao sistema.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteUserDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={deletingUser}
              onClick={handleDeleteUser}
              className="bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs"
            >
              {deletingUser ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> : null}
              Excluir Usuário
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
