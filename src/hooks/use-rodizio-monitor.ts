import { useEffect, useRef, useState } from 'react'
import { captureCurrentCoordinates } from '@/services/geolocationService'
import { checkRodizioSp, RodizioCheckResult } from '@/lib/rodizioSp'

/**
 * Monitoramento periódico de entrada em Área de Rodízio (Centro Expandido de SP).
 *
 * Enquanto houver um apontamento de trajeto em curso (sessão ativa), verifica a posição
 * do GPS a cada ~50 segundos (e imediatamente na ativação). Quando detecta que o veículo
 * ENTROU na área de rodízio no dia/horário restrito da placa, dispara o alerta uma única
 * vez por evento de entrada: só volta a disparar quando o veículo SAI da área e entra
 * novamente (ou quando uma nova perna/registro reinicia o ciclo, via `sessionKey`).
 *
 * IMPORTANTE: o monitoramento funciona apenas com o app aberto em uso (aba ativa) —
 * navegadores suspendem timers/geolocalização em segundo plano. Se o GPS for negado ou
 * ficar indisponível, o hook degrada silenciosamente (sem alertas, sem travar o fluxo).
 */

export interface RodizioEntryAlert {
  placa?: string
  plateEndDigit: string | null
  dayOfWeekName: string
  detectedAt: string
  explanation: string
  /** Apontamento (vehicle_usage_logs) em curso no momento da detecção */
  logId?: string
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
}): UseRodizioMonitorReturn {
  const { enabled, placa, sessionKey = '', intervalMs = INTERVALO_PADRAO_MS, logId } = params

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

  const clearAlert = () => setAlert(null)

  useEffect(() => {
    if (!enabled) {
      setMonitoring(false)
      setAlert(null)
      setDentroDaAreaAgora(false)
      wasInsideActiveRef.current = null
      consecutiveGpsFailuresRef.current = 0
      return
    }

    // Nova perna / nova sessão: rearma o gatilho de entrada
    wasInsideActiveRef.current = null
    consecutiveGpsFailuresRef.current = 0
    setMonitoring(true)

    let cancelled = false

    const check = async () => {
      try {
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

        consecutiveGpsFailuresRef.current = 0
        setGpsIndisponivel(false)
        setLastCoords({ latitude: geo.latitude, longitude: geo.longitude })
        setLastCheckAt(new Date())

        const result: RodizioCheckResult = checkRodizioSp({
          placa,
          latitude: geo.latitude,
          longitude: geo.longitude,
          date: new Date(),
        })
        setDentroDaAreaAgora(result.isRodizioActiveForVehicle)

        const wasInside = wasInsideActiveRef.current
        wasInsideActiveRef.current = result.isRodizioActiveForVehicle

        // Dispara SOMENTE na transição fora -> dentro (ou primeira medição já dentro,
        // que não dispara pois o diálogo de apontamento já pediu ciência na partida)
        if (result.isRodizioActiveForVehicle && wasInside === false) {
          setAlert({
            placa,
            plateEndDigit: result.plateEndDigit,
            dayOfWeekName: result.dayOfWeekName,
            detectedAt: new Date().toISOString(),
            explanation: result.ruleExplanation,
            logId,
          })
        }
      } catch {
        if (!cancelled) {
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
  }, [enabled, placa, sessionKey, intervalMs])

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
