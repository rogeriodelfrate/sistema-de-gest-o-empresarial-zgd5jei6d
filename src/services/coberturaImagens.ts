/**
 * Utilitários de IMAGEM para os layouts de Cobertura (v0.0.713) — extraídos do
 * padrão validado da Carta de Isenção (cartaIsencaoTemplateDocx.ts): dimensão
 * lida do IHDR do PNG (JS puro, sem decodificar), data URL decodificada direto
 * via atob (fetch(data:) FALHA — nunca usar) e caixa EMU proporcional com cap.
 */

/** Dimensões reais (largura × altura) de um PNG, lidas do IHDR. null se não for PNG. */
export function dimensaoPngImportada(bytes: Uint8Array): { w: number; h: number } | null {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  if (bytes.length < 24 || !sig.every((b, i) => bytes[i] === b)) return null
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const w = dv.getUint32(16)
  const h = dv.getUint32(20)
  return w > 0 && h > 0 ? { w, h } : null
}

/** EMU por pixel @96dpi (OOXML). */
const EMU_POR_PX = 9525

/** Cap de largura da logomarca no documento: ~6 cm. */
export const LOGOMARCA_EMU_W_MAX = 2160000
/** Cap de altura da assinatura no documento: ~2,3 cm (padrão das assinaturas). */
export const ASSINATURA_EMU_H_MAX = 828000
/** EMU por centímetro (OOXML: 1 cm = 360000 EMU). */
export const EMU_POR_CM = 360000

/**
 * Caixa EMU proporcional à resolução real do PNG (nitidez), com cap por papel:
 * logomarca → cap de largura; assinatura → cap de altura; aspect ratio sempre
 * preservado (nunca achata). Sem IHDR → proporção padrão 200×75.
 */
export function caixaImagemEmu(
  bytes: Uint8Array,
  larguraMaxEmu = LOGOMARCA_EMU_W_MAX,
  alturaMaxEmu = ASSINATURA_EMU_H_MAX,
): { cx: number; cy: number } {
  const dim = dimensaoPngImportada(bytes) ?? { w: 200, h: 75 }
  const ratio = dim.h / dim.w
  let cx = Math.min(larguraMaxEmu, dim.w * EMU_POR_PX)
  let cy = Math.round(cx * ratio)
  if (cy > alturaMaxEmu) {
    cy = alturaMaxEmu
    cx = Math.max(1, Math.round(cy / ratio))
  }
  return { cx: Math.max(1, cx), cy: Math.max(1, cy) }
}

/**
 * Decodifica uma data URL PNG (data:image/png;base64,...) para bytes — SEM
 * fetch (fetch(data:) falha no ambiente de geração). null se inválida.
 */
export function dataUrlParaBytes(dataUrl: string): Uint8Array | null {
  const m = /^data:image\/(?:png|x-png);base64,([A-Za-z0-9+/=\s]+)$/i.exec(dataUrl.trim())
  if (!m) return null
  try {
    const bin = atob(m[1].replace(/\s+/g, ''))
    const bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    return bytes
  } catch (_) {
    return null
  }
}
