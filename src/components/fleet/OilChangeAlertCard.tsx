import React, { useEffect, useState } from 'react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Droplet, AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react'
import { VehicleModel } from '@/types/erp'
import { formatDateTime } from '@/lib/formatters'

/**
 * v0.0.870 — Peça 2 (controle de frota): card do alerta de TROCA DE ÓLEO no
 * painel operacional da Frota. O serviço verificarAlertaTrocaOleo cria a
 * notificação persistente in_app_notifications (tipo frota_avaria, com
 * referencia_id do veículo) quando faltam <= 300 km para o limite da próxima
 * troca. Este card exibe o alerta na aba Diário de Bordo da Frota, seguindo
 * o padrão visual dos cards de avaria existentes (SinistroPendenciasCard):
 * ícone em pill colorida, badge contador e linhas de veículo.
 *
 * Fonte da verdade para "resolvido": a notificação lida = true no
 * in_app_notifications (resolverAlertasTrocaOleoVeiculo), dedupe garantido
 * pelo filtro referencia_id + lida = false do próprio serviço.
 */

interface OilChangeAlert {
  notificationId: string
  veiculoId: string
  veiculo?: VehicleModel
  titulo: string
  mensagem: string
  created: string
}

interface OilChangeAlertCardProps {
  /** Se fornecido, apenas exibe estes veículos (evita nova consulta) */
  vehicles?: VehicleModel[]
  /** Abre o registro de troca de óleo para o veículo do alerta */
  onRegistrarTroca?: (veiculoId: string) => void
  /** Recarrega os dados da frota após resolver (marcar como lida) */
  onResolved?: () => void
}

export const OilChangeAlertCard: React.FC<OilChangeAlertCardProps> = ({
  vehicles,
  onRegistrarTroca,
  onResolved,
}) => {
  const [alerts, setAlerts] = useState<OilChangeAlert[]>([])
  const [loading, setLoading] = useState(false)
  const [resolvingId, setResolvingId] = useState<string | null>(null)

  const loadAlerts = React.useCallback(async () => {
    setLoading(true)
    try {
      const res = await (
        await import('@/lib/pocketbase/client')
      ).default
        .collection('in_app_notifications')
        .getFullList({
          filter: `tipo = "frota_avaria" && lida = false && titulo ~ "Troca de óleo"`,
          sort: '-created',
        })

      const mapped: OilChangeAlert[] = res.map((n: any) => ({
        notificationId: n.id,
        veiculoId: n.referencia_id || '',
        titulo: n.titulo || 'Troca de óleo necessária',
        mensagem: n.mensagem || '',
        created: n.created || '',
        veiculo: vehicles?.find((v) => v.id === n.referencia_id),
      }))
      setAlerts(mapped)
    } catch (err) {
      console.warn('Erro ao carregar alertas de troca de óleo:', err)
      setAlerts([])
    } finally {
      setLoading(false)
    }
  }, [vehicles])

  useEffect(() => {
    loadAlerts()
  }, [loadAlerts])

  // Recalcula kmRestante ao vivo com base no veículo (km_atual pode ter mudado)
  const kmRestanteDe = (alert: OilChangeAlert): number | null => {
    const v = alert.veiculo
    if (!v) return null
    const limite = v.proxima_troca_oleo_km || 0
    if (limite <= 0) return null
    return limite - (v.km_atual || 0)
  }

  const resolverAlerta = async (alert: OilChangeAlert) => {
    setResolvingId(alert.notificationId)
    try {
      const pb = (await import('@/lib/pocketbase/client')).default
      await pb.collection('in_app_notifications').update(alert.notificationId, { lida: true })
      setAlerts((prev) => prev.filter((a) => a.notificationId !== alert.notificationId))
      onResolved?.()
    } catch (err) {
      console.warn('Erro ao resolver alerta de troca de óleo:', err)
    } finally {
      setResolvingId(null)
    }
  }

  if (loading && alerts.length === 0) {
    return (
      <Card className="border-amber-200 shadow-sm bg-white">
        <CardContent className="p-4 flex items-center gap-2 text-xs text-amber-800">
          <RefreshCw className="h-4 w-4 animate-spin" />
          Carregando alertas de troca de óleo...
        </CardContent>
      </Card>
    )
  }

  if (alerts.length === 0) {
    return null
  }

  return (
    <Card className="border-amber-300 shadow-sm bg-white">
      <CardHeader className="pb-3 border-b border-amber-100">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-lg bg-amber-100 text-amber-800">
            <Droplet className="h-5 w-5" />
          </div>
          <div>
            <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              Alerta de Troca de Óleo
              <Badge
                variant="outline"
                className="bg-amber-50 text-amber-900 border-amber-300 text-xs font-semibold"
              >
                {alerts.length} {alerts.length === 1 ? 'veículo' : 'veículos'} na zona de troca
              </Badge>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500">
              Veículos a 300 km ou menos do limite da próxima troca de óleo — providencie a troca na
              oficina
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-3 space-y-2.5">
        {alerts.map((alert) => {
          const kmRestante = kmRestanteDe(alert)
          const vencido = kmRestante !== null && kmRestante <= 0
          const placa =
            alert.veiculo?.placa || alert.titulo.replace('Troca de óleo necessária: ', '')
          const marcaModelo = alert.veiculo?.marca_modelo || ''

          return (
            <div
              key={alert.notificationId}
              className="rounded-xl border p-3 space-y-2 shadow-xs bg-white"
              style={{ borderColor: vencido ? '#e4e4e7' : '#fde68a' }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <div
                    className={`p-2 rounded-lg shrink-0 ${
                      vencido ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    {vencido ? (
                      <AlertTriangle className="h-4 w-4" />
                    ) : (
                      <Droplet className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-mono font-bold text-slate-900 text-sm">{placa}</span>
                      {marcaModelo && (
                        <span className="text-xs text-slate-500 truncate max-w-[160px]">
                          {marcaModelo}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Registrado em {alert.created ? formatDateTime(alert.created) : '—'}
                    </div>
                  </div>
                </div>

                {kmRestante !== null && (
                  <Badge
                    variant="outline"
                    className={`text-[10px] font-bold shrink-0 ${
                      vencido
                        ? 'bg-red-100 text-red-900 border-red-300'
                        : 'bg-amber-50 text-amber-900 border-amber-300'
                    }`}
                  >
                    {vencido
                      ? `VENCIDO há ${Math.abs(kmRestante).toLocaleString('pt-BR')} km`
                      : `Faltam ${kmRestante.toLocaleString('pt-BR')} km`}
                  </Badge>
                )}
              </div>

              <div className="text-xs text-slate-700 bg-amber-50/60 border border-amber-100 rounded-lg p-2 leading-relaxed">
                {alert.mensagem}
              </div>

              {/* Km atual x limite, quando o veículo está carregado */}
              {alert.veiculo && (
                <div className="grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] uppercase text-slate-500 block font-medium">
                      Km atual
                    </span>
                    <span className="font-bold text-slate-900 font-mono">
                      {(alert.veiculo.km_atual || 0).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="text-[10px] uppercase text-slate-500 block font-medium">
                      Km limite
                    </span>
                    <span className="font-bold text-slate-900 font-mono">
                      {(alert.veiculo.proxima_troca_oleo_km || 0).toLocaleString('pt-BR')}
                    </span>
                  </div>
                  <div
                    className={`p-2 rounded-lg border ${
                      vencido ? 'bg-red-50 border-red-200' : 'bg-amber-50 border-amber-200'
                    }`}
                  >
                    <span
                      className={`text-[10px] uppercase block font-medium ${
                        vencido ? 'text-red-700' : 'text-amber-700'
                      }`}
                    >
                      Restante
                    </span>
                    <span
                      className={`font-bold font-mono ${
                        vencido ? 'text-red-900' : 'text-amber-900'
                      }`}
                    >
                      {kmRestante !== null ? Math.abs(kmRestante).toLocaleString('pt-BR') : '—'}
                      {kmRestante !== null && (vencido ? ' km atrás' : ' km')}
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-2 pt-0.5">
                {onRegistrarTroca && alert.veiculoId && (
                  <Button
                    type="button"
                    onClick={() => onRegistrarTroca(alert.veiculoId)}
                    className="flex-1 h-10 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg flex items-center justify-center gap-1.5 active:scale-95 transition-transform shadow-xs"
                  >
                    <Droplet className="h-4 w-4" />
                    Registrar Troca de Óleo
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={resolvingId === alert.notificationId}
                  onClick={() => resolverAlerta(alert)}
                  className="h-10 px-3 border-slate-200 text-slate-600 hover:bg-slate-50 font-semibold text-xs flex items-center gap-1.5"
                >
                  {resolvingId === alert.notificationId ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  {resolvingId === alert.notificationId ? 'Resolvendo...' : 'Resolvido'}
                </Button>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

export default OilChangeAlertCard
