import pb from '@/lib/pocketbase/client'
import { VehicleUsageLogModel } from '@/types/erp'
import { calculateHaversineDistance } from '@/services/geolocationService'

export interface DestinationComparisonResult {
  hasReference: boolean
  distanciaMetros?: number
  excedeTolerancia: boolean
  motivo?: 'sem_referencia' | 'dentro_tolerancia' | 'divergencia_detectada'
}

/**
 * Compara as coordenadas reais capturadas na chegada contra o destino indicado (salvo ou geocodificado na largada).
 * REGRA ESTRITA: Se o destino NÃO tem coordenadas válidas (nula, indefinida ou 0,0), a checagem é marcada
 * como "sem referência" (hasReference: false) sem calcular distância falsa nem aplicar fallback (0,0).
 * Divergência só ocorre quando as coordenadas são válidas, a distância for plausível e exceder a tolerância (500m).
 */
export function checkChegadaDestinationProximity(
  currentLat: number | null | undefined,
  currentLng: number | null | undefined,
  targetLat: number | null | undefined,
  targetLng: number | null | undefined,
  toleranciaMetros: number = 500,
): DestinationComparisonResult {
  const isInvalid = (val: number | null | undefined) => val == null || isNaN(val) || val === 0

  if (
    isInvalid(currentLat) ||
    isInvalid(currentLng) ||
    isInvalid(targetLat) ||
    isInvalid(targetLng)
  ) {
    return {
      hasReference: false,
      excedeTolerancia: false,
      motivo: 'sem_referencia',
    }
  }

  const dist = calculateHaversineDistance(
    currentLat as number,
    currentLng as number,
    targetLat as number,
    targetLng as number,
  )

  const distRound = Math.round(dist)
  const excede = distRound > toleranciaMetros

  return {
    hasReference: true,
    distanciaMetros: distRound,
    excedeTolerancia: excede,
    motivo: excede ? 'divergencia_detectada' : 'dentro_tolerancia',
  }
}

/**
 * Busca o último registro de parada de um veículo (tipo 'Chegada a Destino' ou 'Fim de Trajeto')
 * para verificar se o ponto de partida do novo trajeto está no mesmo local geográfico.
 */
export async function getLastVehicleStopLog(
  vehicleId: string,
): Promise<VehicleUsageLogModel | null> {
  if (!vehicleId) return null

  try {
    const res = await pb.collection('vehicle_usage_logs').getList<VehicleUsageLogModel>(1, 1, {
      filter: `veiculo = "${vehicleId}" && (tipo_registro = "Chegada a Destino" || tipo_registro = "Fim de Trajeto")`,
      sort: '-data_hora,-created',
    })

    if (res.items.length > 0) {
      return res.items[0]
    }

    // Se não encontrou parada específica, busca o último registro de qualquer tipo como referência alternativa
    const anyRes = await pb.collection('vehicle_usage_logs').getList<VehicleUsageLogModel>(1, 1, {
      filter: `veiculo = "${vehicleId}"`,
      sort: '-data_hora,-created',
    })

    return anyRes.items.length > 0 ? anyRes.items[0] : null
  } catch (err) {
    console.warn('Erro ao consultar último registro de parada do veículo:', err)
    return null
  }
}
