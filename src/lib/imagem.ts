// Utilitário compartilhado de imagem (captura em campo).
// Conversão de File ⇄ data URL e compressão JPEG para anexo de foto
// (comprovante de baixa, recibo de abastecimento, km do painel etc.).
//
// COMPRESSÃO: a foto do celular chega em resolução cheia (8-12MP) e o data
// URL/attachment estoura o limite do corpo da chamada à API. Toda foto
// passa por comprimirImagemParaDataUrl / comprimirImagemParaArquivo ANTES
// do upload — canvas: maior borda ≤ 1600px, JPEG, qualidade degradada até
// caber no orçamento de bytes (texto de cupom continua legível).

export async function fileToDataUrl(file: File): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (ev) => {
      const result = ev.target?.result
      if (typeof result === 'string' && result) resolve(result)
      else reject(new Error('Não foi possível carregar a foto selecionada'))
    }
    reader.onerror = () => reject(new Error('Não foi possível carregar a foto selecionada'))
    reader.readAsDataURL(file)
  })
}

export interface CompressaoImagemOpcoes {
  /** Maior borda máxima em px (padrão 1600 — legível para texto de cupom). */
  maxEdge?: number
  /** Qualidade JPEG inicial, 0-1 (padrão 0.75). */
  qualidade?: number
  /** Orçamento aproximado de bytes do JPEG final (padrão ~900KB). */
  maxBytes?: number
}

const JPEG_MIME = 'image/jpeg'
const QUALIDADE_MINIMA = 0.4

async function carregarImagem(src: string): Promise<HTMLImageElement> {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Não foi possível carregar a foto para compressão'))
    img.src = src
  })
}

/** Igual a desenharRedimensionado, mas pinta fundo branco por baixo
 * (PNG com transparência — ex. assinatura — continua legível em JPEG). */
function desenharRedimensionadoFundoBranco(
  img: HTMLImageElement,
  maxEdge: number,
): HTMLCanvasElement {
  const canvas = desenharRedimensionado(img, maxEdge)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas não suportado neste navegador')
  ctx.globalCompositeOperation = 'destination-over'
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}

/** Desenha a imagem num canvas redimensionado (mantém proporção; nunca amplia). */
function desenharRedimensionado(img: HTMLImageElement, maxEdge: number): HTMLCanvasElement {
  const w = img.naturalWidth || img.width
  const h = img.naturalHeight || img.height
  const escala = Math.min(1, maxEdge / Math.max(w, h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * escala))
  canvas.height = Math.max(1, Math.round(h * escala))
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas não suportado neste navegador')
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

/** Tamanho aproximado em bytes de um data URL base64. */
function estimarBytes(dataUrl: string): number {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1)
  return Math.floor((base64.length * 3) / 4)
}

/** Comprime uma imagem (File, Blob ou data URL) para um data URL JPEG
 * pequeno (limite do corpo da chamada à API). Redimensiona para a maior
 * borda ≤ maxEdge e degrada a qualidade até caber no orçamento de bytes —
 * nunca amplia a imagem. */
export async function comprimirImagemParaDataUrl(
  src: File | Blob | string,
  opcoes?: CompressaoImagemOpcoes,
): Promise<string> {
  const { maxEdge = 1600, qualidade = 0.75, maxBytes = 900_000 } = opcoes || {}
  const objUrl = typeof src === 'string' ? '' : URL.createObjectURL(src)
  try {
    const img = await carregarImagem(typeof src === 'string' ? src : objUrl)
    const canvas = desenharRedimensionado(img, maxEdge)
    let q = qualidade
    let out = canvas.toDataURL(JPEG_MIME, q)
    while (estimarBytes(out) > maxBytes && q > QUALIDADE_MINIMA) {
      q -= 0.15
      out = canvas.toDataURL(JPEG_MIME, q)
    }
    return out
  } finally {
    if (objUrl) URL.revokeObjectURL(objUrl)
  }
}

/** Mesma compressão, devolvida como File JPEG — para anexar a foto ao
 * registro (anexo comprimido ⇒ a releitura pela URL do arquivo também
 * passa no limite de tamanho da API). */
export async function comprimirImagemParaArquivo(
  src: File | Blob,
  opcoes?: CompressaoImagemOpcoes,
): Promise<File> {
  const dataUrl = await comprimirImagemParaDataUrl(src, opcoes)
  const blob = await (await fetch(dataUrl)).blob()
  const baseName = src instanceof File && src.name ? src.name.replace(/\.[^.]+$/, '') : 'foto'
  return new File([blob], `${baseName}.jpg`, { type: JPEG_MIME })
}

/** Compressão para ASSINATURA (traço escuro sobre fundo claro): mesma
 * mecânica de comprimirImagemParaDataUrl, mas com teto e fundo próprios —
 * maior borda ≤ 900px e fundo branco pintado por baixo (PNG com
 * transparência continua legível ao virar JPEG). Teto de bytes bem menor
 * (assinar em tela nunca gera imagem de cupom) para o registro da OS
 * ficar longe do limite de 1MB de JSON do PocketBase. */
export async function comprimirAssinaturaParaDataUrl(
  src: string,
  opcoes?: CompressaoImagemOpcoes,
): Promise<string> {
  return comprimirImagemParaDataUrl(src, {
    maxEdge: 900,
    qualidade: 0.85,
    maxBytes: 120_000,
    ...opcoes,
  })
}
