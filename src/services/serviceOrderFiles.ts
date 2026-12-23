import pb from '@/lib/pocketbase/client'

/**
 * Converte data URL (base64) em File/Blob real para upload multipart
 */
export function dataURLtoFile(dataUrl: string, filename: string): File | null {
  if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:')) {
    return null
  }
  try {
    const arr = dataUrl.split(',')
    const mimeMatch = arr[0].match(/:(.*?);/)
    const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg'
    const bstr = atob(arr[1])
    let n = bstr.length
    const u8arr = new Uint8Array(n)
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n)
    }
    return new File([u8arr], filename, { type: mime })
  } catch (err) {
    console.error('[serviceOrderFiles] Erro ao converter dataURL para File:', err)
    return null
  }
}

/**
 * Redimensiona e comprime uma imagem (File ou Blob ou dataURL) no cliente
 * Mantém no máx 1280px e qualidade JPEG 0.82
 */
export async function compressImageToJpegFile(
  input: File | Blob | string,
  filename: string,
  maxDimension = 1280,
  quality = 0.82,
): Promise<File> {
  return new Promise((resolve, reject) => {
    let sourceUrl = ''
    let isObjectUrl = false

    if (typeof input === 'string') {
      sourceUrl = input
    } else {
      sourceUrl = URL.createObjectURL(input)
      isObjectUrl = true
    }

    const img = new Image()
    img.crossOrigin = 'anonymous'

    img.onload = () => {
      try {
        let { width, height } = img
        if (width > height) {
          if (width > maxDimension) {
            height = Math.round((height * maxDimension) / width)
            width = maxDimension
          }
        } else {
          if (height > maxDimension) {
            width = Math.round((width * maxDimension) / height)
            height = maxDimension
          }
        }

        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')

        if (!ctx) {
          if (isObjectUrl) URL.revokeObjectURL(sourceUrl)
          // fallback sem canvas
          if (input instanceof File) return resolve(input)
          return reject(new Error('Canvas 2D context não disponível'))
        }

        // Fundo branco se imagem tiver transparência antes de converter para JPEG
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, width, height)
        ctx.drawImage(img, 0, 0, width, height)

        canvas.toBlob(
          (blob) => {
            if (isObjectUrl) URL.revokeObjectURL(sourceUrl)
            if (!blob) {
              if (input instanceof File) return resolve(input)
              return reject(new Error('Falha ao gerar blob comprimido'))
            }
            const cleanName =
              filename.endsWith('.jpg') || filename.endsWith('.jpeg')
                ? filename
                : `${filename.replace(/\.[^/.]+$/, '')}.jpg`
            const file = new File([blob], cleanName, { type: 'image/jpeg' })
            resolve(file)
          },
          'image/jpeg',
          quality,
        )
      } catch (err) {
        if (isObjectUrl) URL.revokeObjectURL(sourceUrl)
        reject(err)
      }
    }

    img.onerror = (e) => {
      if (isObjectUrl) URL.revokeObjectURL(sourceUrl)
      reject(new Error('Falha ao carregar imagem para compressão: ' + e))
    }

    img.src = sourceUrl
  })
}

/**
 * Converte data URL (base64) em File preservando o mime original — mantido
 * como utilitário interno de compatibilidade para outras telas que gravam
 * imagens pequenas como arquivo.
 */
export function signatureToPngFile(dataUrl: string, filename: string): File | null {
  return dataURLtoFile(dataUrl, filename.endsWith('.png') ? filename : `${filename}.png`)
}

/**
 * Fotos de galeria gravadas em versões legadas como data URL base64 grande
 * (às vezes >1MB cada) são reenviadas no JSON do registro a CADA salvamento —
 * causa raiz do erro "The maximum allowed JSON size is 1048576 bytes".
 * Recomprime data URLs que passem do teto (JPEG ≤900px), devolvendo a string
 * compacta para substituir a original antes de montar o payload.
 */
export async function recomprimirDataUrlGrande(dataUrl: string): Promise<string> {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return dataUrl
  if (dataUrl.length <= 120_000) return dataUrl // ~120KB de base64 já é seguro
  try {
    const { comprimirImagemParaDataUrl } = await import('@/lib/imagem')
    return await comprimirImagemParaDataUrl(dataUrl, {
      maxEdge: 900,
      maxBytes: 85_000,
    })
  } catch (err) {
    console.warn('[serviceOrderFiles] Falha ao recomprimir foto legada grande:', err)
    return dataUrl
  }
}

/**
 * Resolve a URL exibível para qualquer campo de imagem da OS.
 * Suporta com compatibilidade retroativa:
 * 1. Data URLs completas (data:image/...) salvas em versões legadas ou em memória
 * 2. URLs absolutas externas (http://, https://)
 * 3. Nome de arquivo armazenado no PocketBase (ex: 'foto_123.jpg') junto com o registro
 * 4. URLs de rota interna PocketBase (/api/files/...)
 */
export function resolveServiceOrderFileUrl(
  recordOrFile?: { id?: string; collectionId?: string; collectionName?: string } | null,
  filenameOrUrl?: string | null,
): string {
  if (!filenameOrUrl || typeof filenameOrUrl !== 'string') return ''
  const trimmed = filenameOrUrl.trim()
  if (!trimmed) return ''

  // 1. Data URL em base64 (memória ou registro legado)
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return trimmed
  }

  // 2. URL externa absoluta
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed
  }

  // 3. Caminho relativo já montado /api/files/...
  if (trimmed.startsWith('/api/files/')) {
    const pbBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')
    return `${pbBase}${trimmed}`
  }

  // 4. Apenas nome do arquivo salvo em campo FileField
  if (
    recordOrFile &&
    recordOrFile.id &&
    (recordOrFile.collectionName || recordOrFile.collectionId)
  ) {
    try {
      return pb.files.getURL(recordOrFile as any, trimmed)
    } catch {
      const pbBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')
      const col = recordOrFile.collectionName || recordOrFile.collectionId || 'service_orders'
      return `${pbBase}/api/files/${col}/${recordOrFile.id}/${trimmed}`
    }
  }

  return trimmed
}
