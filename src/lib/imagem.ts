// Utilitário compartilhado de imagem (captura em campo).
// Conversão de File → data URL para enviar a foto ao agente nativo de
// leitura (rota irmã do km do painel: { image_url: dataUrl }).
//
// COMPRESSÃO (correção do 413 "Request body is too large"): a foto do
// celular chega em resolução cheia (8-12MP) e o data URL estoura o limite
// do corpo da chamada à API de IA (skip-ai). Toda leitura por foto passa
// por comprimirImagemParaDataUrl / comprimirImagemParaArquivo ANTES de
// seguir para a rota de leitura — canvas: maior borda ≤ 1600px, JPEG,
// qualidade degradada até caber no orçamento de bytes (texto de cupom
// continua legível nesse tamanho).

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
 * pequeno o bastante para a leitura por IA. Redimensiona para a maior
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
 * passa no limite da API de IA). */
export async function comprimirImagemParaArquivo(
  src: File | Blob,
  opcoes?: CompressaoImagemOpcoes,
): Promise<File> {
  const dataUrl = await comprimirImagemParaDataUrl(src, opcoes)
  const blob = await (await fetch(dataUrl)).blob()
  const baseName = src instanceof File && src.name ? src.name.replace(/\.[^.]+$/, '') : 'foto'
  return new File([blob], `${baseName}.jpg`, { type: JPEG_MIME })
}
