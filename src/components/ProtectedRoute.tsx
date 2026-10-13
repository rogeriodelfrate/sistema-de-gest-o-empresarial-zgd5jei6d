import React from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2 } from 'lucide-react'

export const ProtectedRoute: React.FC<{
  children?: React.ReactNode
  requiredModule?: string
  requiredAction?: 'consultar' | 'incluir' | 'editar' | 'alterar_status' | 'excluir'
}> = ({ children, requiredModule, requiredAction = 'consultar' }) => {
  const { user, isLoading, hasPermission, getFirstAllowedPath, isContratado, isTecnicoContratado } =
    useAuth()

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

  // Regra prioritária: técnico com vínculo "Contratado" NÃO acessa o módulo Frota,
  // mesmo que a matriz de permissões do usuário tenha frota:consultar = true.
  // Redireciona silenciosamente para a primeira área permitida (sem erro assustador).
  const bloquearFrotaContratado =
    requiredModule === 'frota' && (isContratado || isTecnicoContratado)

  if (
    requiredModule &&
    (bloquearFrotaContratado || !hasPermission(requiredModule, requiredAction))
  ) {
    // Diagnóstico e fallback consciente:
    // Se o usuário não tem permissão para a rota solicitada, envia para a primeira rota permitida
    // evitando loop infinito caso fallbackPath seja idêntico à rota atual
    console.warn(
      `[ProtectedRoute] Acesso negado ao módulo "${requiredModule}" (ação: "${requiredAction}"). Redirecionando...`,
    )
    const fallbackPath = getFirstAllowedPath()
    return <Navigate to={fallbackPath} replace />
  }

  if (children) {
    return <>{children}</>
  }

  return <Outlet />
}

export const PublicRoute: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const { user, isLoading, getFirstAllowedPath } = useAuth()

  if (isLoading) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-50">
        <Loader2 className="h-8 w-8 animate-spin text-teal-700" />
      </div>
    )
  }

  if (user) {
    const dest = getFirstAllowedPath()
    return <Navigate to={dest} replace />
  }

  if (children) {
    return <>{children}</>
  }

  return <Outlet />
}
