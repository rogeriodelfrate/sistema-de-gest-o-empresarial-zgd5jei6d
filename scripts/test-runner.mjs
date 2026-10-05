import fs from 'node:fs'

const buf = fs.readFileSync('src/assets/carimbo.pdf-68567.jpg')
let type = 'unknown'
let w = 0,
  h = 0
if (buf[0] === 0xff && buf[1] === 0xd8) {
  type = 'jpeg'
  let offset = 2
  while (offset < buf.length) {
    if (buf[offset] !== 0xff) {
      offset++
      continue
    }
    const marker = buf[offset + 1]
    if (marker === 0xc0 || marker === 0xc2) {
      h = buf.readUInt16BE(offset + 5)
      w = buf.readUInt16BE(offset + 7)
      break
    }
    offset += 2 + buf.readUInt16BE(offset + 2)
  }
}

let log = `TYPE: ${type}, W: ${w}, H: ${h}, SIZE: ${buf.length}\n`
for (const mod of ['sharp', 'canvas', 'jimp', 'jpeg-js', 'pngjs']) {
  try {
    await import(mod)
    log += `Module ${mod} is AVAILABLE!\n`
  } catch (e) {
    log += `Module ${mod} NOT available\n`
  }
}
fs.writeFileSync('scripts/qa-log.txt', log)
