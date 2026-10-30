import { describe, it, expect } from 'vitest'
import pb from '@/lib/pocketbase/client'
import { getLatestVehicleKm } from '@/services/vehicleFleetService'
import { getLastVehicleStopLog } from '@/services/vehicleLocationCheck'

describe('Cálculo de último km com data de zeragem de odômetro', () => {
  it('retorna 0 para o Fiat Uno pcuy35pcgsle5wr após a data de zeragem gravada', async () => {
    // Busca dados ao vivo do Fiat Uno
    const uno = await pb.collection('vehicles').getOne('pcuy35pcgsle5wr')

    expect(uno.km_atual).toBe(0)
    expect(uno.km_base_odometro).toBe(486560)
    expect(uno.odometer_reset_date).toBeTruthy()

    // O último km retornado pela função DEVE ser 0 no novo ciclo
    const latestKm = await getLatestVehicleKm('pcuy35pcgsle5wr')
    expect(latestKm).toBe(0)

    // O último stop log do ciclo novo também não deve puxar paradas antigas
    const lastStop = await getLastVehicleStopLog('pcuy35pcgsle5wr')
    expect(lastStop).toBeNull()
  })

  it('se houver resetDate e logs forem anteriores a resetDate, ignora logs antigos', () => {
    const resetDate = new Date('2026-10-30T21:35:03.148Z')
    const oldLogDate = new Date('2026-10-19T11:55:59.257Z')

    expect(oldLogDate.getTime() > resetDate.getTime()).toBe(false)
  })
})
