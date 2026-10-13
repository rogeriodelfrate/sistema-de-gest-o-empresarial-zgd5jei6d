import pb from '@/lib/pocketbase/client'
import { VehicleUsageLogModel } from '@/types/erp'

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
