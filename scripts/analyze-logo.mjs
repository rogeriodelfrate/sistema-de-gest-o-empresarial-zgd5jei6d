import fs from 'node:fs'
import { inflateSync } from 'node:zlib'

function decodePng(buf) {
  let offset = 8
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
      console.log(
        `IHDR: width=${width}, height=${height}, bitDepth=${bitDepth}, colorType=${colorType}`,
      )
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

const buf = fs.readFileSync('src/assets/logo-3d-trasnparente-84129.png')
const decoded = decodePng(buf)
console.log(`Successfully decoded: ${decoded.width}x${decoded.height}`)

// Encontrar bounding box dos pixels não-transparentes (alpha > 10)
let minX = decoded.width,
  maxX = 0,
  minY = decoded.height,
  maxY = 0
let nonTransparentCount = 0

for (let y = 0; y < decoded.height; y++) {
  for (let x = 0; x < decoded.width; x++) {
    const idx = (y * decoded.width + x) * 4
    const a = decoded.rgba[idx + 3]
    if (a > 10) {
      nonTransparentCount++
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
    }
  }
}

console.log(`Non-transparent pixels: ${nonTransparentCount}`)
console.log(
  `Bounding box: x: [${minX}, ${maxX}] (w=${maxX - minX + 1}), y: [${minY}, ${maxY}] (h=${maxY - minY + 1})`,
)
console.log(`Image aspect ratio: ${(maxX - minX + 1) / (maxY - minY + 1)}`)
