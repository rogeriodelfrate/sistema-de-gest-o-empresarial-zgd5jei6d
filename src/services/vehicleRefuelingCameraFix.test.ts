// Teste de regressão da correção do crash de câmera no abastecimento (mobile
// PWA/Android): "o sistema fecha quando tiro a foto do recibo". Valida por
// LEITURA DE CÓDIGO (o comportamento em si depende de hardware/câmera do
// celular, não reproduzível no build):
// 1. O diálogo de abastecimento NÃO usa mais o overlay getUserMedia
//    (LiveCameraCaptureModal) — causa do crash do webview Android.
// 2. Câmera NATIVA do dispositivo: input file com capture="environment" para
//    o recibo E para a foto do painel (a câmera abre pela intenção do sistema).
// 3. Foto sempre comprimida (lib/imagem) ANTES do preview/validação — data URL
//    gigante em memória também trava o webview.
// 4. Fluxo da galeria INTACTO: input file + fileToDataUrl → validarFotoRecibo
//    → setFotoRecibo (nunca descartada — regra v0.0.859).
// 5. Validação de km INTACTA: mínima = último km registrado (lastKm, via
//    getLatestVehicleKm) + fallback km_atual do veículo no catch.
// 6. Submissão anexa a foto (fotoReciboDataUrl: fotoRecibo).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'

const dialogPath = resolve(__dirname, '../src/components/fleet/VehicleRefuelingDialog.tsx')
const despesasPath = resolve(__dirname, '../src/pages/operacional/LancamentoDespesasPage.tsx')

const dialogCode = readFileSync(dialogPath, 'utf-8')
const despesasCode = readFileSync(despesasPath, 'utf-8')

describe('Câmera nativa no abastecimento — sem crash (leitura de código)', () => {
  it('NÃO usa mais o overlay getUserMedia (causa do crash do webview)', () => {
    expect(dialogCode).not.toContain('LiveCameraCaptureModal')
    expect(dialogCode).not.toContain('getUserMedia')
    expect(dialogCode).not.toContain('cameraModalOpen')
  })

  it('foto do recibo e do painel via câmera NATIVA (capture="environment")', () => {
    // Recibo
    expect(dialogCode).toContain('ref={cameraReciboInputRef}')
    expect(dialogCode).toContain('capture="environment"')
    expect(dialogCode).toContain('cameraReciboInputRef.current?.click()')
    // Painel (leitura do km)
    expect(dialogCode).toContain('ref={cameraPainelInputRef}')
    expect(dialogCode).toContain('cameraPainelInputRef.current?.click()')
    // Câmera nativa reusa o MESMO tratamento da galeria
    expect(dialogCode.match(/onChange={handleFileSelect}/g)?.length).toBe(2)
    expect(dialogCode.match(/onChange={handleFileSelectPainel}/g)?.length).toBe(2)
  })

  it('foto é comprimida ANTES do preview/validação (memória do celular)', () => {
    expect(dialogCode).toContain('const comprimida = await comprimirImagemParaDataUrl(file)')
  })

  it('foto do recibo nunca é descartada (validação auxiliar — v0.0.859)', () => {
    // Preview imediato e anexo permanente, em qualquer caminho
    expect(dialogCode).toContain('setFotoRecibo(comprimida) // preview imediato')
    expect(dialogCode).toContain('setFotoRecibo((prev) => prev ?? dataUrl)')
    expect(dialogCode).toContain('fotoReciboDataUrl: fotoRecibo')
  })

  it('validação de km INTACTA (odômetro mínimo + fallback)', () => {
    expect(dialogCode).toContain('const currentHighest = await getLatestVehicleKm(vId)')
    expect(dialogCode).toContain('const fallbackKm = found?.km_atual || 0')
    expect(dialogCode).toContain('if (kmNumber < lastKm) {')
    expect(dialogCode).toContain('Km menor que o anterior')
    expect(dialogCode).toContain('min={lastKm}')
    expect(dialogCode).toContain(
      "disabled={saving || !fotoRecibo || (km !== '' && Number(km) < lastKm)}",
    )
  })

  it('Despesas (Operacional) mantém a mesma câmera nativa estável', () => {
    expect(despesasCode).toContain('capture="environment"')
    expect(despesasCode).toContain('comprimirImagemParaDataUrl')
  })
})
