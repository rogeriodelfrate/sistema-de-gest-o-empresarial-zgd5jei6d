// Teste de regressão da correção do crash de câmera no abastecimento (mobile
// PWA/Android): "o sistema fecha quando tiro a foto do recibo". Valida por
// LEITURA DE CÓDIGO (o comportamento em si depende de hardware/câmera do
// celular, não reproduzível no build):
// 1. O diálogo de abastecimento NÃO usa o overlay getUserMedia
//    (LiveCameraCaptureModal) — causa do crash do webview Android.
// 2. Câmera NATIVA do dispositivo: input file com capture="environment" para
//    a foto do recibo (a câmera abre pela intenção do sistema). A leitura IA
//    do painel (km) foi REMOVIDA — foto do painel não existe mais aqui
//    (v0.0.924: toda foto é somente anexo, sem IA).
// 3. Foto sempre comprimida (lib/imagem) ANTES do preview/leitura do QR —
//    data URL gigante em memória também trava o webview.
// 4. Fluxo da galeria INTACTO: input file → comprimir → preview → setFotoRecibo
//    (nunca descartada — regra v0.0.859).
// 5. Validação de km INTACTA: mínima = último km registrado (lastKm, via
//    getLatestVehicleKm) + fallback km_atual do veículo no catch.
// 6. Submissão anexa a foto (fotoReciboDataUrl: fotoRecibo).
// 7. Leitura QR local da NFC-e INTACTA (src/lib/qrcode.ts — zero IA).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { resolve } from 'node:path'

const dialogPath = resolve(__dirname, '../src/components/fleet/VehicleRefuelingDialog.tsx')
const despesasPath = resolve(__dirname, '../src/pages/operacional/LancamentoDespesasPage.tsx')

const dialogCode = readFileSync(dialogPath, 'utf-8')
const despesasCode = readFileSync(despesasPath, 'utf-8')

describe('Câmera nativa no abastecimento — sem crash (leitura de código)', () => {
  it('NÃO usa o overlay getUserMedia (causa do crash do webview)', () => {
    expect(dialogCode).not.toContain('LiveCameraCaptureModal')
    expect(dialogCode).not.toContain('getUserMedia')
    expect(dialogCode).not.toContain('cameraModalOpen')
  })

  it('leitura IA do painel REMOVIDA — foto do painel não existe mais (v0.0.924)', () => {
    expect(dialogCode).not.toContain('cameraPainelInputRef')
    expect(dialogCode).not.toContain('handleFileSelectPainel')
    expect(dialogCode).not.toContain('leituraKmPainelService')
    expect(dialogCode).not.toContain('/frota/km/ler-painel')
  })

  it('foto do recibo via câmera NATIVA (capture="environment")', () => {
    expect(dialogCode).toContain('ref={cameraReciboInputRef}')
    expect(dialogCode).toContain('capture="environment"')
    expect(dialogCode).toContain('cameraReciboInputRef.current?.click()')
    // Câmera nativa reusa o MESMO tratamento da galeria (2 inputs, 1 handler)
    expect(dialogCode.match(/onChange={handleFileSelect}/g)?.length).toBe(2)
  })

  it('foto é comprimida ANTES do preview/leitura do QR (memória do celular)', () => {
    expect(dialogCode).toContain('await comprimirImagemParaDataUrl(file)')
    expect(dialogCode).toContain(
      'setFotoRecibo(dataUrl) // preview imediato; foto segue como anexo',
    )
  })

  it('leitura QR local da NFC-e INTACTA (zero IA — v0.0.920 Rodada 2)', () => {
    expect(dialogCode).toContain('lerDadosNfceDeImagem')
    expect(dialogCode).toContain('[QR] Abastecimento — NFC-e lida do cupom:')
  })

  it('foto do recibo nunca é descartada (anexo permanente — v0.0.859)', () => {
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
