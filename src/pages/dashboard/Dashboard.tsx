import React, { useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { DashboardGestaoView } from './DashboardGestaoView'
import { DashboardComercialView } from './DashboardComercialView'
import { DashboardAdministrativoView } from './DashboardAdministrativoView'
import { DashboardOperacionalView } from './DashboardOperacionalView'
import { LayoutDashboard, TrendingUp, Building2, Wrench, Lock } from 'lucide-react'

export type DashboardPanelKey = 'gestao' | 'comercial' | 'administrativo' | 'operacional'

interface PanelOption {
  key: DashboardPanelKey
  label: string
  sublabel: string
  path: string
  icon: React.ElementType
  color: string
}

export default function Dashboard() {
  const { user, isAdmin, isGestor, isSupervisor, isCoordenador } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()

  /**
   * REGRAS DE ACESSO POR PERFIL:
   * - Admin e Gestor: Acesso irrestrito aos 4 painéis (Gestão, Comercial, Administrativo, Operacional)
   * - Supervisor e Coordenador: Acesso conforme suas atribuições
   *   (Comercial vê Comercial e Gestão; Coordenador Técnico/Operacional vê Operacional e Gestão; etc.)
   *   Aqui liberamos por padrão os painéis setoriais para Coordenadores/Supervisores e Gestão Geral
   * - Técnico / Funcionário comum: Apenas o painel Gestão (se tiver acesso ao módulo)
   */
  const allowedPanels = useMemo(() => {
    const isLeadership = isAdmin || isGestor
    const isMidLeadership = isSupervisor || isCoordenador

    const userRoleStr = (user?.role || '').toLowerCase()

    return {
      gestao: true, // Todos que acessam /dashboard têm acesso ao Gestão Geral
      comercial:
        isLeadership ||
        isMidLeadership ||
        userRoleStr.includes('comercial') ||
        userRoleStr.includes('vendas'),
      administrativo:
        isLeadership ||
        isMidLeadership ||
        userRoleStr.includes('adm') ||
        userRoleStr.includes('rh'),
      operacional:
        isLeadership ||
        isMidLeadership ||
        userRoleStr.includes('operac') ||
        userRoleStr.includes('tecnic'),
    }
  }, [user, isAdmin, isGestor, isSupervisor, isCoordenador])

  // Determinar painel ativo pela URL (/dashboard, /dashboard/comercial, /dashboard/administrativo, /dashboard/operacional)
  const activeTab: DashboardPanelKey = useMemo(() => {
    const pathname = location.pathname.toLowerCase()
    if (pathname.includes('/comercial')) return 'comercial'
    if (pathname.includes('/administrativo')) return 'administrativo'
    if (pathname.includes('/operacional')) return 'operacional'
    return 'gestao'
  }, [location.pathname])

  const panels: PanelOption[] = [
    {
      key: 'gestao',
      label: 'Gestão Geral',
      sublabel: 'Visão consolidada',
      path: '/dashboard',
      icon: LayoutDashboard,
      color: 'text-teal-700 bg-teal-50 border-teal-200',
    },
    {
      key: 'comercial',
      label: 'Comercial',
      sublabel: 'Vendas & Metas',
      path: '/dashboard/comercial',
      icon: TrendingUp,
      color: 'text-emerald-700 bg-emerald-50 border-emerald-200',
    },
    {
      key: 'operacional',
      label: 'Operacional',
      sublabel: 'Frota, OS & Estoque',
      path: '/dashboard/operacional',
      icon: Wrench,
      color: 'text-sky-700 bg-sky-50 border-sky-200',
    },
    {
      key: 'administrativo',
      label: 'Administrativo',
      sublabel: 'DP, Sanções & Compras',
      path: '/dashboard/administrativo',
      icon: Building2,
      color: 'text-purple-700 bg-purple-50 border-purple-200',
    },
  ]

  const hasAccessToActive = allowedPanels[activeTab]

  return (
    <div className="space-y-5">
      {/* Segmented Control / Submenu no topo (Mobile-first responsivo com rolagem horizontal suave) */}
      <div className="sticky top-0 z-20 bg-slate-100/90 backdrop-blur-md pt-1 pb-2 border-b border-slate-200 -mx-3 px-3 sm:mx-0 sm:px-0">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-1">
          {panels.map((p) => {
            const isSelected = activeTab === p.key
            const isAllowed = allowedPanels[p.key]
            const Icon = p.icon

            return (
              <button
                key={p.key}
                type="button"
                onClick={() => {
                  if (isAllowed) {
                    navigate(p.path)
                  }
                }}
                disabled={!isAllowed}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-150 border ${
                  isSelected
                    ? 'bg-slate-900 text-white border-slate-900 shadow-sm'
                    : isAllowed
                      ? 'bg-white text-slate-700 hover:bg-slate-50 border-slate-200'
                      : 'bg-slate-100 text-slate-400 border-dashed border-slate-200 cursor-not-allowed opacity-60'
                }`}
              >
                <Icon
                  className={`h-4 w-4 ${
                    isSelected ? 'text-teal-400' : isAllowed ? 'text-slate-500' : 'text-slate-400'
                  }`}
                />
                <span>{p.label}</span>
                {!isAllowed && <Lock className="h-3 w-3 text-slate-400 ml-0.5" />}
              </button>
            )
          })}
        </div>
      </div>

      {/* Renderização do Painel Ativo */}
      {!hasAccessToActive ? (
        <div className="p-8 text-center bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="mx-auto w-12 h-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mb-3">
            <Lock className="h-6 w-6" />
          </div>
          <h3 className="text-base font-bold text-slate-900">Acesso Restrito ao Painel</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
            Seu perfil atual não possui permissão para visualizar os indicadores deste painel
            setorial. Consulte a administração da RD Engenharia para solicitar liberação.
          </p>
        </div>
      ) : activeTab === 'comercial' ? (
        <DashboardComercialView />
      ) : activeTab === 'operacional' ? (
        <DashboardOperacionalView />
      ) : activeTab === 'administrativo' ? (
        <DashboardAdministrativoView />
      ) : (
        <DashboardGestaoView />
      )}
    </div>
  )
}
