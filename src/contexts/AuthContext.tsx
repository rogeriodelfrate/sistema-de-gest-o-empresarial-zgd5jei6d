import React, { createContext, useContext, useEffect, useState } from 'react'
import pb from '@/lib/pocketbase/client'
import { RecordModel } from 'pocketbase'

export type UserRole = 'Admin' | 'Financeiro' | 'Operador' | 'Consultor'

export interface AuthContextType {
  user: RecordModel | null
  role: UserRole
  isLoading: boolean
  hasPermission: (
    module: string,
    action?: 'view' | 'create' | 'update' | 'delete' | 'emit',
  ) => boolean
  login: (email: string, pass: string) => Promise<void>
  logout: () => void
  refreshUser: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<RecordModel | null>(pb.authStore.record)
  const [role, setRole] = useState<UserRole>('Operador')
  const [isLoading, setIsLoading] = useState<boolean>(true)

  const fetchRole = async (userId: string) => {
    try {
      const records = await pb.collection('user_roles').getList(1, 1, {
        filter: `user = "${userId}"`,
      })
      if (records.items.length > 0) {
        setRole(records.items[0].role as UserRole)
      } else {
        // Padrão se for o usuário mestre inicial
        if (pb.authStore.record?.email === 'rogeriodelfrate@gmail.com') {
          setRole('Admin')
        } else {
          setRole('Operador')
        }
      }
    } catch {
      setRole('Operador')
    }
  }

  const refreshUser = async () => {
    if (pb.authStore.isValid && pb.authStore.record) {
      setUser(pb.authStore.record)
      await fetchRole(pb.authStore.record.id)
    } else {
      setUser(null)
      setRole('Operador')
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
  }

  const logout = () => {
    pb.authStore.clear()
    setUser(null)
    setRole('Operador')
  }

  // Regras de RBAC descritas no PRD:
  // Admin: acesso total
  // Financeiro: Financeiro, Fiscal (view/emit), Orçamentos, Propostas/Contratos, Clientes, Produtos — sem Configurações/Usuários
  // Operador: Orçamentos, Ordens de Serviço, Estoque (movimentação), Propostas/Contratos — sem Configurações, Financeiro, Fiscal
  // Consultor: somente leitura em módulos exceto Configurações e Fiscal
  const hasPermission = (
    module: string,
    action: 'view' | 'create' | 'update' | 'delete' | 'emit' = 'view',
  ): boolean => {
    if (!user) return false
    if (role === 'Admin') return true

    if (action === 'delete') {
      // Somente admin deleta dados críticos
      return false
    }

    if (role === 'Financeiro') {
      if (['configuracoes', 'usuarios'].includes(module)) return false
      return true
    }

    if (role === 'Operador') {
      if (['financeiro', 'fiscal', 'configuracoes', 'usuarios'].includes(module)) return false
      return true
    }

    if (role === 'Consultor') {
      if (['configuracoes', 'fiscal'].includes(module)) return false
      // Consultor só visualiza
      return action === 'view'
    }

    return false
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        role,
        isLoading,
        hasPermission,
        login,
        logout,
        refreshUser,
      }}
    >
      {children}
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
