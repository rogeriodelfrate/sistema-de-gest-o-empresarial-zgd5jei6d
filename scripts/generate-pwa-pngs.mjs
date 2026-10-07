import fs from 'node:fs'
import { inflateSync } from 'node:zlib'
import { encodePng } from './png-encoder.mjs'

function decodePng(buf) {
  let offset = 8 // skip signature
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  const idatChunks = []

  while (offset < buf.length) {
    const length = buf.readUInt32BE(offset)
    const type = buf.toString('ascii', offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + length)
    offset += 12 + length

    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idatChunks.push(data)
    } else if (type === 'IEND') {
      break
    }
  }

  const compressedData = Buffer.concat(idatChunks)
  const uncompressed = inflateSync(compressedData)

  const bytesPerPixel = colorType === 6 ? 4 : colorType === 2 ? 3 : 4
  const stride = width * bytesPerPixel
  const rgba = Buffer.alloc(width * height * 4)

  let srcOffset = 0
  const prevLine = Buffer.alloc(stride)
  const currLine = Buffer.alloc(stride)

  for (let y = 0; y < height; y++) {
    const filter = uncompressed[srcOffset++]
    for (let i = 0; i < stride; i++) {
      currLine[i] = uncompressed[srcOffset++]
    }

    if (filter === 1) {
      for (let i = bytesPerPixel; i < stride; i++) {
        currLine[i] = (currLine[i] + currLine[i - bytesPerPixel]) & 0xff
      }
    } else if (filter === 2) {
      for (let i = 0; i < stride; i++) {
        currLine[i] = (currLine[i] + prevLine[i]) & 0xff
      }
    } else if (filter === 3) {
      for (let i = 0; i < stride; i++) {
        const left = i >= bytesPerPixel ? currLine[i - bytesPerPixel] : 0
        const up = prevLine[i]
        currLine[i] = (currLine[i] + Math.floor((left + up) / 2)) & 0xff
      }
    } else if (filter === 4) {
      for (let i = 0; i < stride; i++) {
        const a = i >= bytesPerPixel ? currLine[i - bytesPerPixel] : 0
        const b = prevLine[i]
        const c = i >= bytesPerPixel ? prevLine[i - bytesPerPixel] : 0
        const p = a + b - c
        const pa = Math.abs(p - a)
        const pb = Math.abs(p - b)
        const pc = Math.abs(p - c)
        let pr = c
        if (pa <= pb && pa <= pc) pr = a
        else if (pb <= pc) pr = b
        currLine[i] = (currLine[i] + pr) & 0xff
      }
    }

    currLine.copy(prevLine)

    const dstRow = y * width * 4
    if (colorType === 6) {
      currLine.copy(rgba, dstRow)
    } else if (colorType === 2) {
      for (let x = 0; x < width; x++) {
        rgba[dstRow + x * 4] = currLine[x * 3]
        rgba[dstRow + x * 4 + 1] = currLine[x * 3 + 1]
        rgba[dstRow + x * 4 + 2] = currLine[x * 3 + 2]
        rgba[dstRow + x * 4 + 3] = 255
      }
    }
  }

  return { width, height, rgba }
}

/**
 * Recorta pixels transparentes ao redor da logo original para que o dimensionamento
 * e alinhamento fiquem perfeitos e centralizados no ícone.
 */
function cropTransparent(sourceImg, alphaThreshold = 8) {
  let minX = sourceImg.width
  let maxX = 0
  let minY = sourceImg.height
  let maxY = 0
  let hasPixels = false

  for (let y = 0; y < sourceImg.height; y++) {
    for (let x = 0; x < sourceImg.width; x++) {
      const idx = (y * sourceImg.width + x) * 4
      const a = sourceImg.rgba[idx + 3]
      if (a > alphaThreshold) {
        hasPixels = true
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (!hasPixels) {
    return sourceImg
  }

  // Margem leve de 8px para não cortar anti-aliasing fino
  minX = Math.max(0, minX - 8)
  minY = Math.max(0, minY - 8)
  maxX = Math.min(sourceImg.width - 1, maxX + 8)
  maxY = Math.min(sourceImg.height - 1, maxY + 8)

  const croppedW = maxX - minX + 1
  const croppedH = maxY - minY + 1
  const croppedRgba = Buffer.alloc(croppedW * croppedH * 4)

  for (let y = 0; y < croppedH; y++) {
    const srcY = minY + y
    const srcStart = (srcY * sourceImg.width + minX) * 4
    const srcEnd = srcStart + croppedW * 4
    const dstStart = y * croppedW * 4
    sourceImg.rgba.copy(croppedRgba, dstStart, srcStart, srcEnd)
  }

  return { width: croppedW, height: croppedH, rgba: croppedRgba }
}

function createPwaIcon({
  targetSize,
  sourceImg,
  bgR = 15,
  bgG = 23,
  bgB = 42,
  paddingPercent = 0.08,
  maskable = false,
  badgeBg = true, // Adiciona sutileza/fundo de contraste para a logo se destacar perfeitamente
}) {
  const targetBuffer = Buffer.alloc(targetSize * targetSize * 4)

  // Para maskable: safe zone é os 80% centrais (10% de padding nas bordas pelo menos, usamos 18% para respiro visual)
  // Para ícone normal: ~9% de padding dá um visual imponente e legível na tela do celular
  const effectivePadding = maskable ? 0.2 : paddingPercent
  const availableWidth = targetSize * (1 - 2 * effectivePadding)
  const availableHeight = targetSize * (1 - 2 * effectivePadding)

  const scale = Math.min(availableWidth / sourceImg.width, availableHeight / sourceImg.height)

  const scaledW = Math.round(sourceImg.width * scale)
  const scaledH = Math.round(sourceImg.height * scale)
  const offsetX = Math.round((targetSize - scaledW) / 2)
  const offsetY = Math.round((targetSize - scaledH) / 2)

  // Preenche fundo com cor corporativa #0F172A (azul noite profundo) ou sutil gradiente
  const cx = targetSize / 2
  const cy = targetSize / 2
  const maxDist = Math.sqrt(cx * cx + cy * cy)

  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      const idx = (y * targetSize + x) * 4

      // Gradiente radial muito sutil para valorizar a logo em 3D
      const dx = x - cx
      const dy = y - cy
      const dist = Math.sqrt(dx * dx + dy * dy) / maxDist

      // Centro ligeiramente mais iluminado (#1E293B -> #0F172A)
      const r = Math.round(bgR + (1 - dist) * 10)
      const g = Math.round(bgG + (1 - dist) * 12)
      const b = Math.round(bgB + (1 - dist) * 16)

      targetBuffer[idx] = Math.min(255, r)
      targetBuffer[idx + 1] = Math.min(255, g)
      targetBuffer[idx + 2] = Math.min(255, b)
      targetBuffer[idx + 3] = 255
    }
  }

  // Opcional: disco de apoio branco translúcido sutil atrás do miolo da logo
  // para garantir legibilidade impecável dos tons escuros da engrenagem e texto "SEGURANÇA"
  if (badgeBg) {
    const badgeRadius = Math.min(scaledW, scaledH) * 0.44
    for (let y = 0; y < targetSize; y++) {
      for (let x = 0; x < targetSize; x++) {
        const dx = x - cx
        const dy = y - cy
        const dist = Math.sqrt(dx * dx + dy * dy)
        if (dist <= badgeRadius + 24) {
          const idx = (y * targetSize + x) * 4
          let badgeAlpha = 0.95
          if (dist > badgeRadius) {
            badgeAlpha = 0.95 * (1 - (dist - badgeRadius) / 24)
          }
          if (badgeAlpha > 0) {
            // Mistura suave de fundo branco (#FFFFFF) atrás da logo
            const curR = targetBuffer[idx]
            const curG = targetBuffer[idx + 1]
            const curB = targetBuffer[idx + 2]
            targetBuffer[idx] = Math.round(255 * badgeAlpha + curR * (1 - badgeAlpha))
            targetBuffer[idx + 1] = Math.round(255 * badgeAlpha + curG * (1 - badgeAlpha))
            targetBuffer[idx + 2] = Math.round(255 * badgeAlpha + curB * (1 - badgeAlpha))
          }
        }
      }
    }
  }

  // Desenha a logo oficial centralizada com interpolação bilinear
  for (let dstY = 0; dstY < scaledH; dstY++) {
    const py = dstY / scale
    const y0 = Math.floor(py)
    const y1 = Math.min(sourceImg.height - 1, y0 + 1)
    const fy = py - y0

    const targetY = offsetY + dstY
    if (targetY < 0 || targetY >= targetSize) continue

    for (let dstX = 0; dstX < scaledW; dstX++) {
      const px = dstX / scale
      const x0 = Math.floor(px)
      const x1 = Math.min(sourceImg.width - 1, x0 + 1)
      const fx = px - x0

      const targetX = offsetX + dstX
      if (targetX < 0 || targetX >= targetSize) continue

      const idx00 = (y0 * sourceImg.width + x0) * 4
      const idx10 = (y0 * sourceImg.width + x1) * 4
      const idx01 = (y1 * sourceImg.width + x0) * 4
      const idx11 = (y1 * sourceImg.width + x1) * 4

      const r =
        (1 - fx) * (1 - fy) * sourceImg.rgba[idx00] +
        fx * (1 - fy) * sourceImg.rgba[idx10] +
        (1 - fx) * fy * sourceImg.rgba[idx01] +
        fx * fy * sourceImg.rgba[idx11]

      const g =
        (1 - fx) * (1 - fy) * sourceImg.rgba[idx00 + 1] +
        fx * (1 - fy) * sourceImg.rgba[idx10 + 1] +
        (1 - fx) * fy * sourceImg.rgba[idx01 + 1] +
        fx * fy * sourceImg.rgba[idx11 + 1]

      const b =
        (1 - fx) * (1 - fy) * sourceImg.rgba[idx00 + 2] +
        fx * (1 - fy) * sourceImg.rgba[idx10 + 2] +
        (1 - fx) * fy * sourceImg.rgba[idx01 + 2] +
        fx * fy * sourceImg.rgba[idx11 + 2]

      const a =
        (1 - fx) * (1 - fy) * sourceImg.rgba[idx00 + 3] +
        fx * (1 - fy) * sourceImg.rgba[idx10 + 3] +
        (1 - fx) * fy * sourceImg.rgba[idx01 + 3] +
        fx * fy * sourceImg.rgba[idx11 + 3]

      const normalizedAlpha = a / 255
      if (normalizedAlpha <= 0) continue

      const targetIdx = (targetY * targetSize + targetX) * 4
      const currentBgA = targetBuffer[targetIdx + 3] / 255

      const outA = normalizedAlpha + currentBgA * (1 - normalizedAlpha)
      if (outA > 0) {
        targetBuffer[targetIdx] = Math.round(
          (r * normalizedAlpha + targetBuffer[targetIdx] * currentBgA * (1 - normalizedAlpha)) /
            outA,
        )
        targetBuffer[targetIdx + 1] = Math.round(
          (g * normalizedAlpha + targetBuffer[targetIdx + 1] * currentBgA * (1 - normalizedAlpha)) /
            outA,
        )
        targetBuffer[targetIdx + 2] = Math.round(
          (b * normalizedAlpha + targetBuffer[targetIdx + 2] * currentBgA * (1 - normalizedAlpha)) /
            outA,
        )
        targetBuffer[targetIdx + 3] = Math.round(outA * 255)
      }
    }
  }

  return encodePng(targetSize, targetSize, targetBuffer)
}

function verifyGeneratedPngs() {
  const checkFiles = [
    { file: 'public/pwa-icon-192.png', size: 192 },
    { file: 'public/pwa-icon-512.png', size: 512 },
    { file: 'public/pwa-icon-maskable-512.png', size: 512 },
    { file: 'public/pwa-192.png', size: 192 },
    { file: 'public/pwa-512.png', size: 512 },
    { file: 'public/pwa-512-maskable.png', size: 512 },
    { file: 'public/apple-touch-icon.png', size: 180 },
  ]
  const report = {}
  for (const item of checkFiles) {
    if (!fs.existsSync(item.file)) {
      throw new Error(`File ${item.file} missing!`)
    }
    const buf = fs.readFileSync(item.file)
    const decoded = decodePng(buf)
    if (decoded.width !== item.size || decoded.height !== item.size) {
      throw new Error(
        `Dimensions mismatch for ${item.file}: expected ${item.size}, got ${decoded.width}`,
      )
    }
    report[item.file] = {
      size: `${decoded.width}x${decoded.height}`,
      bytes: buf.length,
      valid: true,
    }
  }
  fs.writeFileSync('public/pwa-icons-manifest.json', JSON.stringify(report, null, 2))
}

function run() {
  const officialLogoPath = 'src/assets/logo-3d-trasnparente-84129.png'
  const logoBuf = fs.readFileSync(officialLogoPath)
  const rawLogo = decodePng(logoBuf)
  console.log(`Official logo decoded successfully: ${rawLogo.width}x${rawLogo.height}`)

  const logo = cropTransparent(rawLogo)
  console.log(
    `Logo tightly cropped to content: ${logo.width}x${logo.height} (aspect ratio: ${(logo.width / logo.height).toFixed(2)})`,
  )

  const targets = [
    // Padrões do pedido do usuário
    { file: 'public/pwa-icon-192.png', size: 192, maskable: false },
    { file: 'public/pwa-icon-512.png', size: 512, maskable: false },
    { file: 'public/pwa-icon-maskable-512.png', size: 512, maskable: true },
    // Aliases compatíveis com manifest anterior
    { file: 'public/pwa-192.png', size: 192, maskable: false },
    { file: 'public/pwa-512.png', size: 512, maskable: false },
    { file: 'public/pwa-512-maskable.png', size: 512, maskable: true },
    // Ícone para dispositivos Apple iOS
    { file: 'public/apple-touch-icon.png', size: 180, maskable: false },
  ]

  const results = {}

  for (const t of targets) {
    const png = createPwaIcon({
      targetSize: t.size,
      sourceImg: logo,
      bgR: 15,
      bgG: 23,
      bgB: 42,
      paddingPercent: 0.08,
      maskable: t.maskable,
      badgeBg: true,
    })

    // Validação da imagem gerada: decodificar novamente para garantir integridade
    const decodedVerification = decodePng(png)
    if (decodedVerification.width !== t.size || decodedVerification.height !== t.size) {
      throw new Error(
        `Erro na validação do PNG ${t.file}: dimensões esperadas ${t.size}x${t.size}, obtidas ${decodedVerification.width}x${decodedVerification.height}`,
      )
    }

    fs.writeFileSync(t.file, png)
    console.log(
      `Gerado e validado: ${t.file} (${t.size}x${t.size}), tamanho em bytes: ${png.length}`,
    )

    // Armazenar base64 caso queiramos exportar em JS/TS
    results[t.file] = {
      size: t.size,
      bytes: png.length,
      base64Len: png.toString('base64').length,
    }
  }

  // Gera também favicon-32.png e favicon.ico (compatibilidade direta com PNG 32x32 em formato ICO)
  const fav32 = createPwaIcon({
    targetSize: 32,
    sourceImg: logo,
    bgR: 15,
    bgG: 23,
    bgB: 42,
    paddingPercent: 0.06,
    maskable: false,
    badgeBg: true,
  })
  fs.writeFileSync('public/favicon-32x32.png', fav32)

  // Criar ICO com cabeçalho ICO e corpo PNG 32x32
  const icoHeader = Buffer.alloc(6)
  icoHeader.writeUInt16LE(0, 0) // Reserved
  icoHeader.writeUInt16LE(1, 2) // Type 1 = ICO
  icoHeader.writeUInt16LE(1, 4) // 1 image

  const icoEntry = Buffer.alloc(16)
  icoEntry.writeUInt8(32, 0) // Width 32
  icoEntry.writeUInt8(32, 1) // Height 32
  icoEntry.writeUInt8(0, 2) // Color palette
  icoEntry.writeUInt8(0, 3) // Reserved
  icoEntry.writeUInt16LE(1, 4) // Color planes
  icoEntry.writeUInt16LE(32, 6) // Bits per pixel
  icoEntry.writeUInt32LE(fav32.length, 8) // Size of image data
  icoEntry.writeUInt32LE(22, 12) // Offset of image data (6 + 16 = 22)

  fs.writeFileSync('public/favicon.ico', Buffer.concat([icoHeader, icoEntry, fav32]))

  // Gerar SVG que incorpora a imagem oficial em base64 garantindo nitidez e fallback
  const logoBase64 = fs.readFileSync(officialLogoPath).toString('base64')
  const logoDataUri = `data:image/png;base64,${logoBase64}`

  const pwaIconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="pwaBg" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#1E293B" />
      <stop offset="100%" stop-color="#0F172A" />
    </radialGradient>
    <filter id="pwaShadow" x="-10%" y="-10%" width="120%" height="120%">
      <feDropShadow dx="0" dy="8" stdDeviation="10" flood-color="#000000" flood-opacity="0.4" />
    </filter>
  </defs>
  <!-- Background rounded rect -->
  <rect width="512" height="512" rx="108" fill="url(#pwaBg)" />
  <rect x="8" y="8" width="496" height="496" rx="100" fill="none" stroke="#334155" stroke-width="3" opacity="0.4" />
  <!-- Contrast badge behind 3D official logo -->
  <circle cx="256" cy="256" r="190" fill="#FFFFFF" opacity="0.96" filter="url(#pwaShadow)" />
  <!-- Official RD Engenharia & Segurança Logo -->
  <image href="${logoDataUri}" x="40" y="40" width="432" height="432" preserveAspectRatio="xMidYMid meet" />
</svg>
`
  fs.writeFileSync('public/pwa-icon.svg', pwaIconSvg)

  const pwaMaskableSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <radialGradient id="pwaMaskBg" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="#1E293B" />
      <stop offset="100%" stop-color="#0F172A" />
    </radialGradient>
  </defs>
  <!-- Full bleed for maskable canvas -->
  <rect width="512" height="512" fill="url(#pwaMaskBg)" />
  <!-- Safe zone badge and official logo scaled to fit in central 80% (radius 160) -->
  <circle cx="256" cy="256" r="162" fill="#FFFFFF" opacity="0.96" />
  <image href="${logoDataUri}" x="76" y="76" width="360" height="360" preserveAspectRatio="xMidYMid meet" />
</svg>
`
  fs.writeFileSync('public/pwa-icon-maskable.svg', pwaMaskableSvg)

  fs.writeFileSync('public/pwa-icons-manifest.json', JSON.stringify(results, null, 2))
  console.log('Todos os ícones PNG PWA gerados e verificados com sucesso!')
  verifyGeneratedPngs()
}

run()
