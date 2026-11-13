import { useEffect, useRef, useState } from 'react'
import { captureCurrentCoordinates } from '@/services/geolocationService'
import { checkRodizioSp, RodizioCheckResult } from '@/lib/rodizioSp'

/**
 * Monitoramento periódico de entrada em Área de Rodízio (Centro Expandido de SP).
 *
 * REGRA CONFIRMADA PELO USUÁRIO (14/11/2026): o alerta dispara pelo DESTINO do trajeto —
 * quando o destino declarado da sessão ativa está dentro da área de rodízio no dia/horário
 * restrito da placa, o pop-up de ciência é disparado, INDEPENDENTE da origem. Quando não
 * há coordenadas de destino na sessão, o monitor degrada para a posição do GPS (comportamento
 * original), também avaliado pela mesma regra de área.
 *
 * Enquanto houver um apontamento de trajeto em curso (sessão ativa), verifica a cada ~50s
 * (e imediatamente na ativação). Dispara o alerta uma única vez por evento: no modo GPS,
 * só na transição fora → dentro; no modo DESTINO, uma vez por destino declarado (nova perna
 * com novo destino reavalia e pode disparar novamente).
 *
 * IMPORTANTE: o monitoramento funciona apenas com o app aberto em uso (aba ativa) —
 * navegadores suspendem timers/geolocalização em segundo plano. Se o GPS for negado ou
 * ficar indisponível (e não houver destino declarado), o hook degrada silenciosamente.
 */

export interface RodizioEntryAlert {
  placa?: string
  plateEndDigit: string | null
  dayOfWeekName: string
  detectedAt: string
  explanation: string
  /** Apontamento (vehicle_usage_logs) em curso no momento da detecção */
  logId?: string
  /** Fonte da detecção: 'destino' (coordenada do destino da sessão) ou 'gps' (posição atual) */
  fonte?: 'destino' | 'gps'
  /** Erro opcional ao registrar a ciência (exibido no modal) */
  registrationError?: string
}

export interface UseRodizioMonitorReturn {
  monitoring: boolean
  gpsIndisponivel: boolean
  lastCheckAt: Date | null
  dentroDaAreaAgora: boolean
  lastCoords: { latitude?: number; longitude?: number } | null
  alert: RodizioEntryAlert | null
  clearAlert: () => void
}

const INTERVALO_PADRAO_MS = 50_000 // ~50s (janela 45-60s)

export function useRodizioMonitor(params: {
  enabled: boolean
  placa?: string
  sessionKey?: string
  intervalMs?: number
  /** Id do apontamento (log) em curso — anexado ao alerta para registrar a ciência */
  logId?: string
  /** Coordenadas do DESTINO declarado da sessão ativa (último apontamento). Quando presentes,
   *  o rodízio é avaliado PELO DESTINO — a origem não importa (regra confirmada pelo usuário). */
  destinoLatitude?: number | null
  destinoLongitude?: number | null
}): UseRodizioMonitorReturn {
  const {
    enabled,
    placa,
    sessionKey = '',
    intervalMs = INTERVALO_PADRAO_MS,
    logId,
    destinoLatitude,
    destinoLongitude,
  } = params

  const [monitoring, setMonitoring] = useState(false)
  const [gpsIndisponivel, setGpsIndisponivel] = useState(false)
  const [lastCheckAt, setLastCheckAt] = useState<Date | null>(null)
  const [dentroDaAreaAgora, setDentroDaAreaAgora] = useState(false)
  const [lastCoords, setLastCoords] = useState<{
    latitude?: number
    longitude?: number
  } | null>(null)
  const [alert, setAlert] = useState<RodizioEntryAlert | null>(null)

  // Estado interno de transição (dentro <-> fora) — evita re-disparo no mesmo evento de entrada
  const wasInsideActiveRef = useRef<boolean | null>(null)
  const consecutiveGpsFailuresRef = useRef(0)
  // Destino já alertado (uma ciência por destino declarado da sessão)
  const alertedDestinoKeyRef = useRef<string | null>(null)

  const clearAlert = () => setAlert(null)

  useEffect(() => {
    if (!enabled) {
      setMonitoring(false)
      setAlert(null)
      setDentroDaAreaAgora(false)
      wasInsideActiveRef.current = null
      consecutiveGpsFailuresRef.current = 0
      alertedDestinoKeyRef.current = null
      return
    }

    // Nova perna / nova sessão: rearma o gatilho de entrada
    wasInsideActiveRef.current = null
    consecutiveGpsFailuresRef.current = 0
    alertedDestinoKeyRef.current = null
    setMonitoring(true)

    let cancelled = false

    // Avaliação pelo DESTINO declarado (regra confirmada): quando o último apontamento da
    // sessão tem coordenadas de destino, elas governam — GPS não é consultado.
    const hasDestino =
      typeof destinoLatitude === 'number' &&
      typeof destinoLongitude === 'number' &&
      !isNaN(destinoLatitude) &&
      !isNaN(destinoLongitude)
    const destinoKey = hasDestino
      ? `${destinoLatitude!.toFixed(6)},${destinoLongitude!.toFixed(6)}`
      : ''

    const check = async () => {
      try {
        let latitude: number
        let longitude: number

        if (hasDestino) {
          latitude = destinoLatitude!
          longitude = destinoLongitude!
          consecutiveGpsFailuresRef.current = 0
          setGpsIndisponivel(false)
        } else {
          const geo = await captureCurrentCoordinates()
          if (cancelled) return

          if (
            geo.withoutGeo ||
            typeof geo.latitude !== 'number' ||
            typeof geo.longitude !== 'number'
          ) {
            // Degradação silenciosa: sem alerta, sem travar o fluxo
            consecutiveGpsFailuresRef.current += 1
            if (consecutiveGpsFailuresRef.current >= 3) setGpsIndisponivel(true)
            return
          }

          latitude = geo.latitude
          longitude = geo.longitude
          consecutiveGpsFailuresRef.current = 0
          setGpsIndisponivel(false)
        }

        setLastCoords({ latitude, longitude })
        setLastCheckAt(new Date())

        const result: RodizioCheckResult = checkRodizioSp({
          placa,
          latitude,
          longitude,
          date: new Date(),
        })
        setDentroDaAreaAgora(result.isRodizioActiveForVehicle)

        const wasInside = wasInsideActiveRef.current
        wasInsideActiveRef.current = result.isRodizioActiveForVehicle

        // Dispara o alerta:
        // - modo DESTINO: uma vez por destino declarado (nova perna = novo destino = reavalia);
        // - modo GPS: somente na transição fora -> dentro (a partida já pediu ciência no diálogo).
        let shouldAlert = false
        if (result.isRodizioActiveForVehicle) {
          if (hasDestino) {
            if (alertedDestinoKeyRef.current !== destinoKey) {
              alertedDestinoKeyRef.current = destinoKey
              shouldAlert = true
            }
          } else if (wasInside === false) {
            shouldAlert = true
          }
        }

        if (shouldAlert) {
          setAlert({
            placa,
            plateEndDigit: result.plateEndDigit,
            dayOfWeekName: result.dayOfWeekName,
            detectedAt: new Date().toISOString(),
            explanation: hasDestino
              ? `DESTINO do trajeto dentro da área de rodízio (Centro Expandido). ${result.ruleExplanation}`
              : result.ruleExplanation,
            logId,
            fonte: hasDestino ? 'destino' : 'gps',
          })
        }
      } catch {
        if (!cancelled && !hasDestino) {
          consecutiveGpsFailuresRef.current += 1
          if (consecutiveGpsFailuresRef.current >= 3) setGpsIndisponivel(true)
        }
      }
    }

    // Primeira verificação imediata, depois periódica
    check()
    const timer = window.setInterval(check, intervalMs)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, placa, sessionKey, intervalMs, destinoLatitude, destinoLongitude])

  return {
    monitoring,
    gpsIndisponivel,
    lastCheckAt,
    dentroDaAreaAgora,
    lastCoords,
    alert,
    clearAlert,
  }
}
