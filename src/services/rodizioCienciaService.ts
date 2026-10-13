import pb from '@/lib/pocketbase/client'
import { VehicleUsageLogModel } from '@/types/erp'
import { sanitizeText } from '@/lib/pocketbase/payload'

export type RodizioCienciaOrigem = 'inicio' | 'destino' | 'destino_manual' | 'monitoramento'

/**
 * Registra a ciência de rodízio do motorista em um apontamento já existente do diário de bordo.
 * Usada pelo alerta "Entrando em Área de Rodízio" durante o trajeto (monitoramento periódico).
 * Atualiza o mesmo campo de ciência já existente (ciencia_rodizio) e marca a origem/data da ciência.
 */
export async function registerRodizioCienciaOnLog(params: {
  logId: string
  origem: RodizioCienciaOrigem
}): Promise<VehicleUsageLogModel> {
  const { logId, origem } = params
  if (!logId) throw new Error('Apontamento não identificado para registrar a ciência.')

  return pb.collection('vehicle_usage_logs').update<VehicleUsageLogModel>(logId, {
    ciencia_rodizio: true,
    rodizio_origem_ciencia: sanitizeText(origem) || origem,
    rodizio_ciencia_data: new Date().toISOString(),
  })
}
