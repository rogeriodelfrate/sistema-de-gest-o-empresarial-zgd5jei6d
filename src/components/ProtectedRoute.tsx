import React from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2 } from 'lucide-react'

export const ProtectedRoute: React.FC<{
  children?: React.ReactNode
  requiredModule?: string
  requiredAction?: 'consultar' | 'incluir' | 'editar' | 'alterar_status' | 'excluir'
}> = ({ children, requiredModule, requiredAction = 'consultar' }) => {
  const { user, isLoading, hasPermission } = useAuth()

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-teal-700" />
          <span className="text-sm font-medium text-slate-600">Carregando sistema...</span>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  if (requiredModule && !hasPermission(requiredModule, requiredAction)) {
    return <Navigate to="/dashboard" replace />
  }

  if (children) {
    return <>{children}</>
  }

  return <Outlet />
}

export const PublicRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-teal-700" />
      </div>
    )
  }

  if (user) {
    return <Navigate to="/dashboard" replace />
  }

  if (children) {
    return <>{children}</>
  }

  return <Outlet />
}
