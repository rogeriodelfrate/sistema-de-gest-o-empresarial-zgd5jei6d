// Teste de regressão mínima da correção v0.0.771 (câmera ao vivo no
// abastecimento). Valida por LEITURA DE CÓDIGO (o comportamento em si depende de
// getUserMedia/hardware, não reproduzível no build):
// 1. VehicleRefuelingDialog bloqueia dismissal Radix enquanto a câmera (portal
//    externo) está aberta — onOpenChange/onInteractOutside/onFocusOutside/
//    onEscapeKeyDown com preventDefault guardados por cameraModalOpen.
// 2. Fluxo da galeria INTACTO: input file + FileReader.readAsDataURL → setFotoRecibo.
// 3. Validação de km INTACTA: mínima = último km registrado (lastKm, via
//    getLatestVehicleKm) + fallback km_atual do veículo no catch.
// 4. LiveCameraCaptureModal confirma a foto via onCapture + onClose (sem
//    fechar o diálogo pai — o fechamento do pai é guardado por cameraModalOpen).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'

const dialogPath = resolve(__dirname, '../src/components/fleet/VehicleRefuelingDialog.tsx')
const cameraPath = resolve(__dirname, '../src/components/service-orders/LiveCameraCaptureModal.tsx')

const dialogCode = readFileSync(dialogPath, 'utf-8')
const cameraCode = readFileSync(cameraPath, 'utf-8')

describe('Correção câmera ao vivo no abastecimento (v0.0.771) — leitura de código', () => {
  it('diálogo bloqueia dismissal Radix enquanto a câmera está aberta', () => {
    // Guard em onOpenChange: câmera aberta → não fechar o pai
    expect(dialogCode).toContain('if (!val && cameraModalOpen) return')
    // Bloqueios de interação/foco externo e Escape (portal em document.body)
    expect(dialogCode).toContain('onEscapeKeyDown={(e) => {')
    expect(dialogCode).toContain('if (cameraModalOpen) e.preventDefault()')
    // Três handlers preventDefault (escape, interactOutside, focusOutside)
    const preventDefaultCount =
      dialogCode.split('if (cameraModalOpen) e.preventDefault()').length - 1
    expect(preventDefaultCount).toBe(3)
  })

  it('câmera modal é renderizada em portal externo (causa-raiz)', () => {
    expect(cameraCode).toContain('createPortal')
    expect(dialogCode).toContain('LiveCameraCaptureModal')
    // onCapture anexa a foto sem fechar o diálogo pai
    expect(dialogCode).toContain('const handleCaptureLivePhoto = (photoDataUrl: string) => {')
    expect(dialogCode).toContain('setFotoRecibo(photoDataUrl)')
  })

  it('fluxo da galeria INTACTO (FileReader → dataUrl → estado)', () => {
    expect(dialogCode).toContain('const handleFileSelect')
    expect(dialogCode).toContain('reader.readAsDataURL(file)')
    expect(dialogCode).toContain('setFotoRecibo(result)')
    expect(dialogCode).toContain('fileInputRef.current?.click()')
    expect(dialogCode).toContain('accept="image/*"')
    // Submissão anexa a foto em ambos os fluxos (mesma variável de estado)
    expect(dialogCode).toContain('fotoReciboDataUrl: fotoRecibo')
  })

  it('validação de km INTACTA (odômetro mínimo + fallback)', () => {
    // Consulta do último km com fallback para km_atual do veículo
    expect(dialogCode).toContain('const currentHighest = await getLatestVehicleKm(vId)')
    expect(dialogCode).toContain('const fallbackKm = found?.km_atual || 0')
    // Validação de km menor que o último registrado
    expect(dialogCode).toContain('if (kmNumber < lastKm) {')
    expect(dialogCode).toContain('Km menor que o anterior')
    // Piso no input + bloqueio do botão salvar
    expect(dialogCode).toContain('min={lastKm}')
    expect(dialogCode).toContain(
      "disabled={saving || !fotoRecibo || (km !== '' && Number(km) < lastKm)}",
    )
  })
})
