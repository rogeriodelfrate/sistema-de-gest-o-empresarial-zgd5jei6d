import React, { createContext, useContext, useEffect, useState, useCallback } from 'react'
import pb from '@/lib/pocketbase/client'
import { RecordModel } from 'pocketbase'
import { PrivacyPolicyModel, EmployeeModel, CommissionPolicyModel } from '@/types/erp'
import {
  getActivePrivacyPolicy,
  checkUserAcceptedPolicy,
  getPendingAcceptanceVersion,
  retryPendingAcceptance,
  clearPendingAcceptance,
} from '@/services/lgpdService'
import { PrivacyAcceptanceModal } from '@/components/privacy/PrivacyAcceptanceModal'
import { CommissionAcceptanceModal } from '@/components/commission/CommissionAcceptanceModal'
import {
  getActiveCommissionPolicy,
  checkUserAcceptedCommissionPolicy,
} from '@/services/commissionPolicyService'

export type AccessLevel =
  | 'Administrador'
  | 'Gestor'
  | 'Consultor Comercial'
  | 'Supervisor'
  | 'Técnico'
  | 'Operacional'
  | 'Administrativo'
  | 'Funcionário'

export type UserRole = 'Admin' | 'Financeiro' | 'Operador' | 'Consultor' | AccessLevel

export interface ModulePermissionActions {
  consultar?: boolean
  incluir?: boolean
  editar?: boolean
  alterar_status?: boolean
  excluir?: boolean
  movimentar_estoque?: boolean // Permissão especial adicional do módulo estoque
  gerenciar_dprh?: boolean // Permissão dedicada de DP/RH (dados sensíveis, desligamentos, férias, etc.)
}

export type PermissionsMatrix = Record<string, ModulePermissionActions>

export type PermissionActionKey =
  | 'consultar'
  | 'incluir'
  | 'editar'
  | 'alterar_status'
  | 'excluir'
  | 'movimentar_estoque'
  | 'gerenciar_dprh'
  | 'view'
  | 'create'
  | 'update'
  | 'delete'
  | 'emit'
  | 'move_stock'

export const SYSTEM_MODULES = [
  { id: 'dashboard', label: 'Dashboard (Gestão)' },
  { id: 'clientes', label: 'Clientes' },
  { id: 'produtos', label: 'Produtos & Serviços' },
  { id: 'fornecedores', label: 'Fornecedores' },
  { id: 'grupos', label: 'Grupos & Subgrupos' },
  { id: 'ambientes_sistemas', label: 'Ambientes / Sistemas' },
  { id: 'propostas_contratos', label: 'Propostas & Contratos' },
  { id: 'ordens_servico', label: 'Ordens de Serviço' },
  { id: 'estoque', label: 'Estoque Central' },
  { id: 'frota', label: 'Veículos / Frota' },
  { id: 'financeiro', label: 'Financeiro (Faturas & Despesas)' },
  { id: 'fiscal', label: 'Fiscal & Documentos Fiscais' },
  { id: 'dprh', label: 'DP / RH (Departamento Pessoal & RH)' },
  { id: 'funcionarios', label: 'Funcionários (RH & Equipe)' },
  { id: 'ponto_jornada', label: 'Ponto & Jornada' },
  { id: 'configuracoes', label: 'Configurações do Sistema' },
] as const
export const DEFAULT_PERMISSIONS_BY_LEVEL: Record<AccessLevel, PermissionsMatrix> = {
  Administrador: {
    dashboard: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    clientes: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: true },
    produtos: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: true },
    fornecedores: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    grupos: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: true },
    ambientes_sistemas: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    propostas_contratos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    ordens_servico: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    estoque: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
      movimentar_estoque: true,
    },
    frota: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    financeiro: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    fiscal: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: true },
    dprh: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
      gerenciar_dprh: true,
    },
    funcionarios: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
    configuracoes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: true,
    },
  },
  Gestor: {
    dashboard: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    clientes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    fornecedores: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    grupos: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: false },
    ambientes_sistemas: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    propostas_contratos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    ordens_servico: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
      movimentar_estoque: true,
    },
    frota: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    financeiro: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    fiscal: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: false },
    dprh: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
      gerenciar_dprh: true,
    },
    funcionarios: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    configuracoes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
  },
  Supervisor: {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    clientes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    grupos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ambientes_sistemas: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ordens_servico: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
      movimentar_estoque: true,
    },
    frota: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    financeiro: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fiscal: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    funcionarios: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    configuracoes: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },
  'Consultor Comercial': {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    dprh: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      gerenciar_dprh: false,
    },
    clientes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    grupos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ambientes_sistemas: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    ordens_servico: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      movimentar_estoque: false,
    },
    frota: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    financeiro: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fiscal: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    funcionarios: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    configuracoes: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },

  Técnico: {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    dprh: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      gerenciar_dprh: false,
    },
    clientes: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    grupos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ambientes_sistemas: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ordens_servico: {
      consultar: true,
      incluir: false,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      movimentar_estoque: false,
    },
    frota: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    financeiro: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fiscal: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    funcionarios: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    configuracoes: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },
  Operacional: {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    dprh: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      gerenciar_dprh: false,
    },
    clientes: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    grupos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ambientes_sistemas: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ordens_servico: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
      movimentar_estoque: false,
    },
    frota: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    financeiro: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fiscal: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    funcionarios: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    configuracoes: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },
  Administrativo: {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    dprh: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
      gerenciar_dprh: true,
    },
    clientes: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    grupos: { consultar: true, incluir: true, editar: true, alterar_status: false, excluir: false },
    ambientes_sistemas: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    ordens_servico: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    estoque: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
      movimentar_estoque: false,
    },
    frota: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    financeiro: {
      consultar: true,
      incluir: true,
      editar: true,
      alterar_status: true,
      excluir: false,
    },
    fiscal: { consultar: true, incluir: true, editar: true, alterar_status: true, excluir: false },
    funcionarios: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    configuracoes: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },
  Funcionário: {
    dashboard: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    dprh: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      gerenciar_dprh: false,
    },
    clientes: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    produtos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fornecedores: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    grupos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ambientes_sistemas: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    propostas_contratos: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ordens_servico: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    estoque: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
      movimentar_estoque: false,
    },
    frota: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    financeiro: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    fiscal: {
      consultar: false,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    funcionarios: {
      consultar: true,
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    ponto_jornada: {
      consultar: true,
      incluir: true,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
    configuracoes: {
      consultar: false, // não tem acesso às configurações gerais da empresa/usuários
      incluir: false,
      editar: false,
      alterar_status: false,
      excluir: false,
    },
  },
}

export interface AuthContextType {
  user: RecordModel | null
  role: UserRole
  nivelAcesso: AccessLevel | null
  roles: AccessLevel[]
  permissions: PermissionsMatrix | null
  isLoading: boolean
  hasPermission: (module: string, action?: PermissionActionKey) => boolean
  hasRole: (role: AccessLevel) => boolean
  isAdmin: boolean
  isGestor: boolean
  isSupervisor: boolean
  isCoordenador: boolean
  isTecnico: boolean
  isConsultor: boolean
  isFuncionarioOnly: boolean
  isContratado: boolean
  isTecnicoContratado: boolean
  loggedEmployee: EmployeeModel | null
  canMoveStock: boolean
  canManagePonto: boolean
  canManageDpRh: boolean
  canManageFrota: boolean
  canGenerateInvoiceFromOS: boolean
  getFirstAllowedPath: () => string
  login: (email: string, pass: string) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<RecordModel | null>(pb.authStore.record)
  const [role, setRole] = useState<UserRole>('Operador')
  const [nivelAcesso, setNivelAcesso] = useState<AccessLevel | null>(null)
  const [userRolesList, setUserRolesList] = useState<AccessLevel[]>([])
  const [permissionsMatrix, setPermissionsMatrix] = useState<PermissionsMatrix | null>(null)
  const [loggedEmployee, setLoggedEmployee] = useState<EmployeeModel | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)

  // LGPD Privacy Policy Acceptance state
  const [pendingPolicy, setPendingPolicy] = useState<PrivacyPolicyModel | null>(null)
  const [showPrivacyModal, setShowPrivacyModal] = useState<boolean>(false)
  const [hasCheckedPrivacy, setHasCheckedPrivacy] = useState<boolean>(false)

  // Commission Policy Acceptance state
  const [pendingCommissionPolicy, setPendingCommissionPolicy] =
    useState<CommissionPolicyModel | null>(null)
  const [showCommissionModal, setShowCommissionModal] = useState<boolean>(false)
  const [hasCheckedCommission, setHasCheckedCommission] = useState<boolean>(false)

  const fetchRole = async (userId: string) => {
    try {
      const records = await pb.collection('user_roles').getList(1, 1, {
        filter: `user = "${userId}"`,
      })
      if (records.items.length > 0) {
        const item = records.items[0]
        setRole(item.role as UserRole)
        const lvl = (item.nivel_acesso ||
          (item.role === 'Admin' ? 'Administrador' : 'Gestor')) as AccessLevel
        setNivelAcesso(lvl)
        const rawRoles = Array.isArray(item.roles) && item.roles.length > 0 ? item.roles : [lvl]
        setUserRolesList(rawRoles as AccessLevel[])
        if (item.permissions && typeof item.permissions === 'object') {
          setPermissionsMatrix(item.permissions)
        } else {
          setPermissionsMatrix(
            DEFAULT_PERMISSIONS_BY_LEVEL[lvl] || DEFAULT_PERMISSIONS_BY_LEVEL['Administrador'],
          )
        }
      } else {
        // Padrão se for o usuário mestre inicial ou sem papel ainda
        if (pb.authStore.record?.email === 'rogeriodelfrate@gmail.com') {
          setRole('Admin')
          setNivelAcesso('Administrador')
          setUserRolesList(['Administrador', 'Técnico', 'Consultor Comercial'])
          setPermissionsMatrix(DEFAULT_PERMISSIONS_BY_LEVEL['Administrador'])
        } else {
          setRole('Operador')
          setNivelAcesso('Operacional')
          setUserRolesList(['Operacional'])
          setPermissionsMatrix(DEFAULT_PERMISSIONS_BY_LEVEL['Operacional'])
        }
      }
    } catch {
      setRole('Operador')
      setNivelAcesso('Operacional')
      setUserRolesList(['Operacional'])
      setPermissionsMatrix(DEFAULT_PERMISSIONS_BY_LEVEL['Operacional'])
    }
  }

  const checkPrivacyStatus = useCallback(async (userId: string) => {
    try {
      const activePolicy = await getActivePrivacyPolicy()
      if (!activePolicy) {
        setShowPrivacyModal(false)
        setPendingPolicy(null)
        setHasCheckedPrivacy(true)
        return
      }

      const hasAccepted = await checkUserAcceptedPolicy(userId, activePolicy.versao)
      if (!hasAccepted) {
        // Aceite marcado como pendente (gravação falhou antes)? Não reexige o modal:
        // o usuário JÁ aceitou — tenta gravar em segundo plano e segue.
        const pendingVersion = getPendingAcceptanceVersion()
        if (pendingVersion === activePolicy.versao) {
          // fire-and-forget: nunca bloqueia a entrada
          void retryPendingAcceptance(userId).then((ok) => {
            if (ok) clearPendingAcceptance(activePolicy.versao)
          })
          setPendingPolicy(activePolicy)
          setShowPrivacyModal(false)
        } else {
          setPendingPolicy(activePolicy)
          setShowPrivacyModal(true)
        }
      } else {
        setPendingPolicy(activePolicy)
        setShowPrivacyModal(false)
        clearPendingAcceptance(activePolicy.versao)
      }
    } catch (e) {
      // Fail-open: falha na verificação NUNCA bloqueia o acesso ao sistema
      console.warn('Falha na verificação de aceite de privacidade (fail-open):', e)
      setShowPrivacyModal(false)
      setPendingPolicy(null)
    } finally {
      setHasCheckedPrivacy(true)
    }
  }, [])

  const checkCommissionStatus = useCallback(async (userId: string) => {
    try {
      const activePolicy = await getActiveCommissionPolicy()
      if (!activePolicy) {
        setShowCommissionModal(false)
        setPendingCommissionPolicy(null)
        setHasCheckedCommission(true)
        return
      }

      const hasAccepted = await checkUserAcceptedCommissionPolicy(userId, activePolicy.versao)
      if (!hasAccepted) {
        setPendingCommissionPolicy(activePolicy)
        setShowCommissionModal(true)
      } else {
        setPendingCommissionPolicy(activePolicy)
        setShowCommissionModal(false)
      }
    } catch (e) {
      // Fail-open: se a política falhar na busca, não bloqueia o usuário
      console.warn('Falha na verificação de aceite de comissão (fail-open):', e)
      setShowCommissionModal(false)
      setPendingCommissionPolicy(null)
    } finally {
      setHasCheckedCommission(true)
    }
  }, [])

  const fetchEmployee = async (userId: string) => {
    try {
      const res = await pb.collection('employees').getList<EmployeeModel>(1, 1, {
        filter: `user = "${userId}"`,
      })
      if (res.items.length > 0) {
        setLoggedEmployee(res.items[0])
      } else {
        setLoggedEmployee(null)
      }
    } catch {
      setLoggedEmployee(null)
    }
  }

  const refreshUser = async () => {
    if (pb.authStore.isValid && pb.authStore.record) {
      setUser(pb.authStore.record)
      await Promise.all([
        fetchRole(pb.authStore.record.id),
        fetchEmployee(pb.authStore.record.id),
        checkPrivacyStatus(pb.authStore.record.id),
        checkCommissionStatus(pb.authStore.record.id),
      ])
    } else {
      setUser(null)
      setRole('Operador')
      setNivelAcesso(null)
      setUserRolesList([])
      setPermissionsMatrix(null)
      setLoggedEmployee(null)
      setShowPrivacyModal(false)
      setPendingPolicy(null)
      setHasCheckedPrivacy(false)
      setShowCommissionModal(false)
      setPendingCommissionPolicy(null)
      setHasCheckedCommission(false)
    }
    setIsLoading(false)
  }

  useEffect(() => {
    refreshUser()
    const unsubscribe = pb.authStore.onChange(() => {
      setUser(pb.authStore.record)
      if (pb.authStore.record) {
        fetchRole(pb.authStore.record.id)
      } else {
        setRole('Operador')
      }
    })
    return () => {
      unsubscribe()
    }
  }, [])

  const login = async (email: string, pass: string) => {
    await pb.collection('users').authWithPassword(email, pass)
    await refreshUser()
    // Retry em segundo plano de aceite LGPD pendente (falha de gravação anterior)
    if (pb.authStore.record?.id) {
      void retryPendingAcceptance(pb.authStore.record.id)
    }
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
    setRole('Operador')
    setNivelAcesso(null)
    setUserRolesList([])
    setPermissionsMatrix(null)
    setLoggedEmployee(null)
    setShowPrivacyModal(false)
    setPendingPolicy(null)
    setHasCheckedPrivacy(false)
    setShowCommissionModal(false)
    setPendingCommissionPolicy(null)
    setHasCheckedCommission(false)
  }

  const handlePolicyAccepted = () => {
    setShowPrivacyModal(false)
  }

  const handleCommissionPolicyAccepted = () => {
    setShowCommissionModal(false)
  }

  const isAdmin =
    role === 'Admin' ||
    nivelAcesso === 'Administrador' ||
    userRolesList.includes('Administrador') ||
    user?.email === 'rogeriodelfrate@gmail.com'

  const isGestor = isAdmin || nivelAcesso === 'Gestor' || userRolesList.includes('Gestor')
  const isSupervisor =
    isAdmin || isGestor || nivelAcesso === 'Supervisor' || userRolesList.includes('Supervisor')
  const isCoordenador = isSupervisor // Coordenadores compartilham prerrogativas de supervisão/gestão
  const isTecnico = isAdmin || userRolesList.includes('Técnico')
  const isConsultor =
    isAdmin || userRolesList.includes('Consultor Comercial') || role === 'Consultor'
  const isFuncionarioOnly =
    !isAdmin &&
    !isGestor &&
    !isSupervisor &&
    (nivelAcesso === 'Funcionário' || userRolesList.includes('Funcionário'))

  // Técnico Contratado: colaborador com tipo_contrato = 'Contratado'
  const isContratado = loggedEmployee?.tipo_contrato === 'Contratado'
  const isTecnicoContratado = !isAdmin && (isContratado || (isTecnico && isContratado))

  // Regra de Estoque Multi-Localização:
  // A transferência manual e atendimento de solicitações de materiais é permitida
  // a gestores, administradores, coordenadores e supervisores, ou usuários com a permissão "Movimentar Estoque" ativa.
  // Técnicos NÃO podem transferir (exceto se tiverem permissão específica ou acumularem cargo de gestão).
  const canMoveStock =
    isAdmin ||
    isGestor ||
    isSupervisor ||
    isCoordenador ||
    !!permissionsMatrix?.estoque?.movimentar_estoque

  // Requisito 3: Opção de gerar fatura não aparece para técnico comum, apenas gestores/admin/supervisores/coordenadores
  // ou quem tem permissão explícita de inclusão no financeiro
  const canGenerateInvoiceFromOS =
    isAdmin ||
    isGestor ||
    isSupervisor ||
    isCoordenador ||
    (permissionsMatrix?.financeiro ? !!permissionsMatrix.financeiro.incluir : false)

  // Permissão "Gerenciar Ponto": Admin e Gestor por padrão, ou permissão explícita
  const canManagePonto =
    isAdmin ||
    isGestor ||
    userRolesList.includes('Administrador') ||
    userRolesList.includes('Gestor') ||
    !!permissionsMatrix?.ponto_jornada?.alterar_status ||
    !!permissionsMatrix?.ponto_jornada?.editar

  // Permissão dedicada "Gerenciar DP / RH" para dados sensíveis, cadastros e aprovações
  const canManageDpRh =
    isAdmin ||
    isGestor ||
    userRolesList.includes('Administrador') ||
    userRolesList.includes('Gestor') ||
    userRolesList.includes('Administrativo') ||
    !!permissionsMatrix?.dprh?.gerenciar_dprh ||
    !!permissionsMatrix?.dprh?.editar ||
    !!permissionsMatrix?.funcionarios?.editar

  const hasRole = (r: AccessLevel): boolean => {
    if (isAdmin) return true
    return userRolesList.includes(r) || nivelAcesso === r
  }

  const normalizeModule = (module: string): string => {
    const m = module.toLowerCase().trim()
    if (
      m === 'proposta' ||
      m === 'propostas' ||
      m === 'contrato' ||
      m === 'contratos' ||
      m === 'orcamento' ||
      m === 'orcamentos' ||
      m === 'propostas_contratos' ||
      m === 'propostas-contratos'
    )
      return 'propostas_contratos'
    if (
      m === 'frota' ||
      m === 'veiculos' ||
      m === 'veiculo' ||
      m === 'veículos' ||
      m === 'veículo' ||
      m === 'fleet'
    )
      return 'frota'
    if (m === 'fornecedores' || m === 'fornecedor') return 'fornecedores'
    if (
      m === 'ordens_servico' ||
      m === 'ordens-servico' ||
      m === 'ordem_servico' ||
      m === 'os' ||
      m === 'servicos_ordens'
    )
      return 'ordens_servico'
    if (
      m === 'ambientes' ||
      m === 'sistemas' ||
      m === 'ambientes_sistemas' ||
      m === 'ambientes-sistemas'
    )
      return 'ambientes_sistemas'
    if (m === 'produtos' || m === 'servicos' || m === 'produtos-servicos' || m === 'tabelas-preco')
      return 'produtos'
    if (
      m === 'grupos' ||
      m === 'subgrupos' ||
      m === 'produtos-grupos' ||
      m === 'subgrupos-produtos'
    )
      return 'grupos'
    if (m === 'dprh' || m === 'dp-rh' || m === 'rh' || m === 'dp') return 'dprh'
    if (m === 'funcionarios') return 'funcionarios'
    if (m === 'usuarios' || m === 'configuracoes' || m === 'settings') return 'configuracoes'
    if (m === 'centros-custo' || m === 'financeiro') return 'financeiro'
    if (m === 'notas-compra' || m === 'notas-recebidas' || m === 'fiscal') return 'fiscal'
    if (m === 'numeros-serie' || m === 'estoque') return 'estoque'
    if (m === 'cliente' || m === 'clientes') return 'clientes'
    if (m === 'dashboard') return 'dashboard'
    if (m === 'ponto' || m === 'ponto-jornada' || m === 'ponto_jornada') return 'ponto_jornada'
    return m
  }

  const normalizeAction = (action: PermissionActionKey): keyof ModulePermissionActions => {
    if (action === 'view') return 'consultar'
    if (action === 'create') return 'incluir'
    if (action === 'update') return 'editar'
    if (action === 'delete') return 'excluir'
    if (action === 'emit') return 'alterar_status'
    if (action === 'move_stock') return 'movimentar_estoque'
    return action
  }

  const hasPermission = (module: string, action: PermissionActionKey = 'consultar'): boolean => {
    if (!user) return false
    // Administrador tem acesso total a tudo
    if (isAdmin) return true

    const normMod = normalizeModule(module)
    const normAct = normalizeAction(action)

    // REGRA ESTRITA (PARTE 1): Técnico cadastrado como CONTRATADO tem acesso SOMENTE a Ordens de Serviço.
    // Bloqueia Dashboard, Clientes, Produtos/Serviços, Grupos, Fornecedores, Estoque, Financeiro,
    // Orçamentos/Propostas, Configurações, Frota, DP/RH, etc. — apenas Ordens de Serviço.
    // Esta regra é prioritária e se sobrepõe a qualquer permissão salva na matriz legada.
    const isContratadoPerfil = (isContratado || isTecnicoContratado) && !isAdmin
    if (isContratadoPerfil) {
      if (normMod === 'ordens_servico') {
        // Acesso liberado para OS (consulta, inclusão, edição)
        return true
      }
      // Bloqueia terminantemente todos os outros módulos
      return false
    }

    // Gestores e Administradores possuem acesso garantido de consulta à frota
    // ANTES de qualquer verificação na matriz gravada (evita bloqueio caso a matriz salva
    // não contenha a chave 'frota' criada após a v0.0.191)
    if (normMod === 'frota') {
      if (normAct === 'consultar' && (isAdmin || isGestor)) {
        return true
      }
      if (
        (normAct === 'incluir' || normAct === 'editar') &&
        (isAdmin || isGestor || isSupervisor)
      ) {
        return true
      }
    }

    // Requisito 1: Somente Administradores e Gestores têm acesso ao Dashboard
    if (normMod === 'dashboard') {
      if (!isGestor) return false
    }

    // Funcionário tem permissão explícita para consultar o módulo de funcionários
    if (isFuncionarioOnly && normMod === 'funcionarios' && normAct === 'consultar') {
      return true
    }

    if (permissionsMatrix && permissionsMatrix[normMod]) {
      return !!permissionsMatrix[normMod][normAct]
    }

    // Fallback de retrocompatibilidade para dados legados sem o módulo novo explícito:
    // Se o usuário tem permissão para 'produtos' e a checagem for 'fornecedores', herda permissão de 'produtos'
    if (normMod === 'fornecedores' && permissionsMatrix && permissionsMatrix['produtos']) {
      return !!permissionsMatrix['produtos'][normAct]
    }
    // Se a checagem for 'frota', herda permissão de 'ordens_servico' ou 'estoque'
    if (normMod === 'frota' && permissionsMatrix) {
      if (permissionsMatrix['frota']) return !!permissionsMatrix['frota'][normAct]
      if (permissionsMatrix['ordens_servico']) return !!permissionsMatrix['ordens_servico'][normAct]
      if (permissionsMatrix['estoque']) return !!permissionsMatrix['estoque'][normAct]
    }

    // Fallback para as permissões do nível principal do usuário
    const levelDefaults = DEFAULT_PERMISSIONS_BY_LEVEL[nivelAcesso || 'Operacional']
    if (levelDefaults && levelDefaults[normMod]) {
      return !!levelDefaults[normMod][normAct]
    }

    return false
  }

  // Permissão de gestão da frota (adicionar/editar veículos e despesas)
  const canManageFrota =
    !isTecnicoContratado &&
    !isContratado &&
    (isAdmin ||
      isGestor ||
      isSupervisor ||
      !!permissionsMatrix?.frota?.editar ||
      !!permissionsMatrix?.frota?.incluir)

  // Retorna a primeira rota navegável permitida para o usuário (redirecionamento da raiz '/')
  // Regra prioritária: técnico Contratado tem acesso SOMENTE a Ordens de Serviço (/ordens-servico)
  const getFirstAllowedPath = (): string => {
    const isContratadoPerfil = (isContratado || isTecnicoContratado) && !isAdmin
    if (isContratadoPerfil) {
      return '/ordens-servico'
    }

    // Regra acordada de ergonomia mobile:
    // No celular (< 1024px), a primeira tela após o login / ao entrar no sistema é o menu de tela cheia (/inicio)
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      return '/inicio'
    }

    if (hasPermission('dashboard', 'consultar')) return '/dashboard'
    if (hasPermission('ordens_servico', 'consultar')) return '/ordens-servico'
    if (hasPermission('clientes', 'consultar')) return '/clientes'
    if (hasPermission('ponto_jornada', 'consultar')) return '/ponto-jornada'
    if (hasPermission('funcionarios', 'consultar')) return '/funcionarios'
    if (hasPermission('propostas_contratos', 'consultar')) return '/propostas-contratos'
    if (hasPermission('produtos', 'consultar')) return '/produtos-servicos'
    if (hasPermission('fornecedores', 'consultar')) return '/fornecedores'
    if (hasPermission('estoque', 'consultar')) return '/estoque'
    if (hasPermission('frota', 'consultar')) return '/frota'
    if (hasPermission('dprh', 'consultar')) return '/dp-rh'
    if (hasPermission('financeiro', 'consultar')) return '/financeiro'
    if (hasPermission('fiscal', 'consultar')) return '/fiscal'
    if (hasPermission('configuracoes', 'consultar')) return '/configuracoes'
    return '/ordens-servico'
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isLoading,
        nivelAcesso,
        roles: userRolesList,
        permissions: permissionsMatrix,
        hasPermission,
        hasRole,
        isAdmin,
        isGestor,
        isSupervisor,
        isCoordenador,
        isTecnico,
        isConsultor,
        isFuncionarioOnly,
        isContratado,
        isTecnicoContratado,
        loggedEmployee,
        canMoveStock,
        canManagePonto,
        canManageDpRh,
        canManageFrota,
        canGenerateInvoiceFromOS,
        getFirstAllowedPath,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
      {user && showPrivacyModal && pendingPolicy && (
        <PrivacyAcceptanceModal
          open={showPrivacyModal}
          policy={pendingPolicy}
          userId={user.id}
          onAccepted={handlePolicyAccepted}
          onLogout={logout}
        />
      )}
      {user && !showPrivacyModal && showCommissionModal && pendingCommissionPolicy && (
        <CommissionAcceptanceModal
          open={showCommissionModal}
          policy={pendingCommissionPolicy}
          userId={user.id}
          userRoleContext={{
            isAdmin,
            isGestor,
            role,
            roles: userRolesList,
            nivelAcesso,
            cargo: loggedEmployee?.cargo,
          }}
          onAccepted={handleCommissionPolicyAccepted}
        />
      )}
    </AuthContext.Provider>
  )
}

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth deve ser usado dentro de um AuthProvider')
  }
  return context
}
