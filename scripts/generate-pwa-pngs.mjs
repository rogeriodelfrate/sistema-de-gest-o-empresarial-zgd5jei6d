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

function createPwaIcon({
  targetSize,
  sourceImg,
  bgR = 15,
  bgG = 23,
  bgB = 42,
  paddingPercent = 0.12,
  maskable = false,
  cornerRadius = 0,
}) {
  const targetBuffer = Buffer.alloc(targetSize * targetSize * 4)

  const effectivePadding = maskable ? 0.2 : paddingPercent
  const availableWidth = targetSize * (1 - 2 * effectivePadding)
  const availableHeight = targetSize * (1 - 2 * effectivePadding)

  const scale = Math.min(availableWidth / sourceImg.width, availableHeight / sourceImg.height)

  const scaledW = Math.round(sourceImg.width * scale)
  const scaledH = Math.round(sourceImg.height * scale)
  const offsetX = Math.round((targetSize - scaledW) / 2)
  const offsetY = Math.round((targetSize - scaledH) / 2)

  // Preenche fundo com cor corporativa #0F172A
  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      const idx = (y * targetSize + x) * 4

      let alpha = 255
      if (cornerRadius > 0 && !maskable) {
        let dx = 0
        let dy = 0
        if (x < cornerRadius) dx = cornerRadius - x
        else if (x >= targetSize - cornerRadius) dx = x - (targetSize - 1 - cornerRadius)

        if (y < cornerRadius) dy = cornerRadius - y
        else if (y >= targetSize - cornerRadius) dy = y - (targetSize - 1 - cornerRadius)

        if (dx > 0 && dy > 0) {
          const dist = Math.sqrt(dx * dx + dy * dy)
          if (dist > cornerRadius) {
            alpha = 0
          } else if (dist > cornerRadius - 1) {
            alpha = Math.round((cornerRadius - dist) * 255)
          }
        }
      }

      targetBuffer[idx] = bgR
      targetBuffer[idx + 1] = bgG
      targetBuffer[idx + 2] = bgB
      targetBuffer[idx + 3] = alpha
    }
  }

  // Desenha logo centralizada com interpolação bilinear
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
      const targetIdx = (targetY * targetSize + targetX) * 4
      const currentBgA = targetBuffer[targetIdx + 3] / 255
      if (currentBgA <= 0) continue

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
  const logoBuf = fs.readFileSync('src/assets/logo-2d-e6fbd.png')
  const logo = decodePng(logoBuf)
  console.log(`Logo decoded successfully: ${logo.width}x${logo.height}`)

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
      paddingPercent: 0.12,
      maskable: t.maskable,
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

  fs.writeFileSync('public/pwa-icons-manifest.json', JSON.stringify(results, null, 2))
  console.log('Todos os ícones PNG PWA gerados e verificados com sucesso!')
  verifyGeneratedPngs()
}

run()
