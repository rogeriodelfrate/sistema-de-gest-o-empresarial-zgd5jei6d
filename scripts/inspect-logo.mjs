import fs from 'node:fs'

const buf = fs.readFileSync('src/assets/logo-2d-e6fbd.png')
console.log('PNG header:', buf.subarray(0, 8))
const w = buf.readUInt32BE(16)
const h = buf.readUInt32BE(20)
console.log(`Logo dimensions: ${w}x${h}, file size: ${buf.length}`)
