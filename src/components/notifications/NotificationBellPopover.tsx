import React, { useState, useEffect, useCallback } from 'react'
import {
  Bell,
  CheckCircle2,
  Clock,
  ArrowRight,
  FileSpreadsheet,
  AlertCircle,
  XCircle,
  Check,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import {
  InAppNotificationModel,
  listInAppNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
} from '@/services/serviceQuoteService'
import pb from '@/lib/pocketbase/client'

export const NotificationBellPopover: React.FC = () => {
  const navigate = useNavigate()
  const { user, loggedEmployee, isAdmin, isGestor } = useAuth()
  const [open, setOpen] = useState(false)
  const [notifications, setNotifications] = useState<InAppNotificationModel[]>([])
  const [loading, setLoading] = useState(false)

  const isGestorOrAdmin = !!(isAdmin || isGestor)

  const loadNotifications = useCallback(async () => {
    if (!user) return
    try {
      setLoading(true)
      const list = await listInAppNotifications({
        userId: user.id,
        employeeId: loggedEmployee?.id,
        isGestorOrAdmin,
        limit: 25,
      })
      setNotifications(Array.isArray(list) ? list : [])
    } catch (e) {
      // Falha graciosa e silenciosa no polling de notificações:
      // nunca propaga erro, nem trava a aplicação ou exibe alertas intrusivos
      console.debug('[NotificationBell] Consulta de notificações indisponível momentaneamente:', e)
      setNotifications((prev) => prev || [])
    } finally {
      setLoading(false)
    }
  }, [user, loggedEmployee?.id, isGestorOrAdmin])

  useEffect(() => {
    loadNotifications()

    // Inscrição em tempo real para novas notificações
    let isSubscribed = true
    try {
      pb.collection('in_app_notifications')
        .subscribe('*', () => {
          if (isSubscribed) {
            loadNotifications()
          }
        })
        .catch((subErr) => {
          console.warn('[NotificationBell] Erro no subscribe:', subErr)
        })
    } catch {
      /* intentionally ignored */
    }

    return () => {
      isSubscribed = false
      try {
        pb.collection('in_app_notifications')
          .unsubscribe('*')
          .catch(() => {})
      } catch {
        /* intentionally ignored */
      }
    }
  }, [loadNotifications])

  const unreadCount = notifications.filter((n) => !n.lida).length

  const handleNotificationClick = async (notif: InAppNotificationModel) => {
    if (!notif.lida) {
      await markNotificationAsRead(notif.id)
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, lida: true } : n)))
    }
    setOpen(false)
    const targetLink = notif.link_acao || notif.link
    if (targetLink) {
      navigate(targetLink)
    } else if (notif.tipo === 'frota_avaria') {
      navigate('/frota')
    } else if (notif.tipo === 'proposta_aprovada' || notif.tipo === 'proposta_recusada') {
      navigate('/propostas')
    } else {
      navigate('/ordens-servico')
    }
  }

  const handleMarkAllRead = async () => {
    await markAllNotificationsAsRead(notifications)
    setNotifications((prev) => prev.map((n) => ({ ...n, lida: true })))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="relative h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900 border-slate-200 bg-white shadow-2xs hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
          title="Notificações e Avisos"
        >
          <Bell className="h-4 w-4 text-slate-600" />
          <span className="hidden sm:inline font-medium text-xs">Avisos</span>
          {unreadCount > 0 && (
            <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-rose-600 px-1 text-[11px] font-bold text-white shadow-xs animate-pulse">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>

      <PopoverContent
        align="end"
        className="w-80 sm:w-96 p-0 shadow-xl border-slate-200 z-50 bg-white rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 bg-slate-50/80 rounded-t-xl">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-teal-700" />
            <span className="font-semibold text-sm text-slate-800">Notificações</span>
            {unreadCount > 0 && (
              <Badge
                variant="secondary"
                className="text-[10px] bg-rose-100 text-rose-700 border-rose-200 font-semibold"
              >
                {unreadCount} nova{unreadCount > 1 ? 's' : ''}
              </Badge>
            )}
          </div>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAllRead}
              className="text-xs text-teal-700 hover:text-teal-900 font-medium flex items-center gap-1 transition-colors"
            >
              <Check className="h-3.5 w-3.5" />
              Marcar todas como lidas
            </button>
          )}
        </div>

        <ScrollArea className="max-h-80 divide-y divide-slate-100">
          {loading && notifications.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Carregando notificações...</div>
          ) : notifications.length === 0 ? (
            <div className="p-8 text-center text-slate-400 flex flex-col items-center gap-2">
              <CheckCircle2 className="h-8 w-8 text-slate-300" />
              <p className="text-xs font-medium text-slate-600">Nenhum aviso no momento</p>
              <p className="text-[11px] text-slate-400">
                Solicitações de orçamento e avisos de OS aparecerão aqui.
              </p>
            </div>
          ) : (
            notifications.map((notif) => {
              const isUnread = !notif.lida
              const isQuote = notif.tipo === 'orcamento_servico'
              const isApprovedProposal = notif.tipo === 'proposta_aprovada'
              const isRejectedProposal = notif.tipo === 'proposta_recusada'
              const isFrota = notif.tipo === 'frota_avaria'

              // Estilo de borda lateral quando não lida
              let unreadBorderClass = 'bg-amber-50/40 border-l-4 border-amber-500'
              if (isApprovedProposal) {
                unreadBorderClass = 'bg-emerald-50/40 border-l-4 border-emerald-500'
              } else if (isRejectedProposal) {
                unreadBorderClass = 'bg-rose-50/40 border-l-4 border-rose-500'
              } else if (isFrota) {
                unreadBorderClass = 'bg-amber-50/60 border-l-4 border-amber-600'
              }

              // Estilo do ícone e container
              let iconBgClass = 'bg-teal-100 text-teal-800'
              let iconElement = <AlertCircle className="h-4 w-4" />

              if (isApprovedProposal) {
                iconBgClass = 'bg-emerald-100 text-emerald-700'
                iconElement = <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              } else if (isRejectedProposal) {
                iconBgClass = 'bg-rose-100 text-rose-700'
                iconElement = <XCircle className="h-4 w-4 text-rose-600" />
              } else if (isQuote) {
                iconBgClass = 'bg-amber-100 text-amber-800'
                iconElement = <FileSpreadsheet className="h-4 w-4" />
              } else if (isFrota) {
                iconBgClass = 'bg-amber-100 text-amber-900'
                iconElement = <AlertCircle className="h-4 w-4 text-amber-700" />
              }

              const actionColorClass = isApprovedProposal
                ? 'text-emerald-700'
                : isRejectedProposal
                  ? 'text-rose-700'
                  : isFrota
                    ? 'text-amber-800'
                    : 'text-teal-700'

              return (
                <div
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif)}
                  className={`p-3.5 cursor-pointer transition-colors flex gap-3 text-left hover:bg-slate-50 ${
                    isUnread ? unreadBorderClass : ''
                  }`}
                >
                  <div
                    className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${iconBgClass}`}
                  >
                    {iconElement}
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-1 mb-0.5">
                      <span
                        className={`text-xs truncate font-semibold ${
                          isUnread ? 'text-slate-900' : 'text-slate-700'
                        }`}
                      >
                        {notif.titulo}
                      </span>
                      {isUnread && <span className="h-2 w-2 rounded-full bg-rose-500 shrink-0" />}
                    </div>

                    <p className="text-xs text-slate-600 line-clamp-2 leading-relaxed">
                      {notif.mensagem}
                    </p>

                    <div className="flex items-center justify-between mt-2 pt-1 border-t border-slate-100/60">
                      <span className="text-[10px] text-slate-400 flex items-center gap-1 font-mono">
                        <Clock className="h-3 w-3" />
                        {new Date(notif.created).toLocaleDateString('pt-BR', {
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>

                      <span
                        className={`text-[11px] font-semibold ${actionColorClass} flex items-center gap-0.5 hover:underline`}
                      >
                        Abrir
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </div>
                </div>
              )
            })
          )}
        </ScrollArea>

        <div className="p-2 border-t border-slate-100 bg-slate-50/50 rounded-b-xl text-center">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setOpen(false)
              navigate('/ordens-servico')
            }}
            className="w-full text-xs text-slate-600 hover:text-slate-900 h-7"
          >
            Ver Ordens de Serviço e Orçamentos
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
