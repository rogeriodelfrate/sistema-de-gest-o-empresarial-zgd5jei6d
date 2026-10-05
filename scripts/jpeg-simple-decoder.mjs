import fs from 'node:fs';

const buf = fs.readFileSync('src/assets/carimbo.pdf-68567.jpg');

let offset = 2;
let width = 0, height = 0;
let precision = 0;
let components = [];
let qTables = {};
let hTablesDC = {};
let hTablesAC = {};
let restartInterval = 0;
let scanComponents = [];
let scanDataOffset = 0;

while (offset < buf.length) {
  if (buf[offset] !== 0xff) { offset++; continue; }
  const marker = buf[offset + 1];
  if (marker === 0xd8) { offset += 2; continue; }
  if (marker === 0xd9) break;

  const len = buf.readUInt16BE(offset + 2);
  const data = buf.subarray(offset + 4, offset + 2 + len);

  if (marker === 0xdb) { // DQT
    let p = 0;
    while (p < data.length) {
      const info = data[p++];
      const id = info & 0x0f;
      const is16 = (info >> 4) === 1;
      const table = new Int32Array(64);
      for (let i = 0; i < 64; i++) {
        table[i] = is16 ? (data[p++] << 8) | data[p++] : data[p++];
      }
      qTables[id] = table;
    }
  } else if (marker === 0xc0) { // SOF0 Baseline
    precision = data[0];
    height = (data[1] << 8) | data[2];
    width = (data[3] << 8) | data[4];
    const compCount = data[5];
    for (let i = 0; i < compCount; i++) {
      components.push({
        id: data[6 + i * 3],
        h: data[7 + i * 3] >> 4,
        v: data[7 + i * 3] & 0x0f,
        qId: data[8 + i * 3]
      });
    }
  } else if (marker === 0xc4) { // DHT
    let p = 0;
    while (p < data.length) {
      const info = data[p++];
      const isAC = (info >> 4) === 1;
      const id = info & 0x0f;
      const counts = [];
      let total = 0;
      for (let i = 0; i < 16; i++) {
        counts.push(data[p++]);
        total += counts[i];
      }
      const values = [];
      for (let i = 0; i < total; i++) {
        values.push(data[p++]);
      }
      const tree = buildHuffmanTree(counts, values);
      if (isAC) hTablesAC[id] = tree;
      else hTablesDC[id] = tree;
    }
  } else if (marker === 0xdd) { // DRI
    restartInterval = (data[0] << 8) | data[1];
  } else if (marker === 0xda) { // SOS
    const compCount = data[0];
    for (let i = 0; i < compCount; i++) {
      scanComponents.push({
        id: data[1 + i * 2],
        dcTable: data[2 + i * 2] >> 4,
        acTable: data[2 + i * 2] & 0x0f
      });
    }
    scanDataOffset = offset + 2 + len;
    break;
  }
  offset += 2 + len;
}

function buildHuffmanTree(counts, values) {
  const root = {};
  let valIdx = 0;
  let code = 0;
  for (let len = 1; len <= 16; len++) {
    const num = counts[len - 1];
    for (let i = 0; i < num; i++) {
      let cur = root;
      for (let bit = len - 1; bit >= 0; bit--) {
        const b = (code >> bit) & 1;
        if (!cur[b]) cur[b] = {};
        cur = cur[b];
      }
      cur.val = values[valIdx++];
      code++;
    }
    code <<= 1;
  }
  return root;
}

class BitReader {
  constructor(buffer, start) {
    this.buffer = buffer;
    this.offset = start;
    this.bits = 0;
    this.bitCount = 0;
  }
  reset() {
    this.bits = 0;
    this.bitCount = 0;
  }
  readBit() {
    if (this.bitCount === 0) {
      if (this.offset >= this.buffer.length) return null;
      let byte = this.buffer[this.offset++];
      if (byte === 0xff) {
        let next = this.buffer[this.offset++];
        while (next === 0xff) {
          next = this.buffer[this.offset++];
        }
        if (next !== 0x00) {
          // Restart marker 0xd0..0xd7
          if (next >= 0xd0 && next <= 0xd7) {
            this.bitCount = 0;
            return this.readBit();
          }
          return null;
        }
      }
      this.bits = byte;
      this.bitCount = 8;
    }
    this.bitCount--;
    return (this.bits >> this.bitCount) & 1;
  }
  readBits(n) {
    let res = 0;
    for (let i = 0; i < n; i++) {
      const bit = this.readBit();
      if (bit === null) return null;
      res = (res << 1) | bit;
    }
    return res;
  }
  decodeSymbol(tree) {
    let cur = tree;
    while (cur && cur.val === undefined) {
      const bit = this.readBit();
      if (bit === null) return null;
      cur = cur[bit];
    }
    return cur ? cur.val : null;
  }
  receiveAndExtend(length) {
    const n = this.readBits(length);
    if (n === null) return null;
    if (n < (1 << (length - 1))) {
      return n + (-1 << length) + 1;
    }
    return n;
  }
}

const ZIGZAG = [
   0,  1,  8, 16,  9,  2,  3, 10,
  17, 24, 32, 25, 18, 11,  4,  5,
  12, 19, 26, 33, 40, 48, 41, 34,
  27, 20, 13,  6,  7, 14, 21, 28,
  35, 42, 49, 56, 57, 50, 43, 36,
  29, 22, 15, 23, 30, 37, 44, 51,
  58, 59, 52, 45, 38, 31, 39, 46,
  53, 60, 61, 54, 47, 55, 62, 63
];

function decodeBlock(reader, dcTree, acTree, qTable, prevDC) {
  const zz = new Int32Array(64);
  const dcCode = reader.decodeSymbol(dcTree);
  let diff = 0;
  if (dcCode > 0) {
    diff = reader.receiveAndExtend(dcCode);
  }
  const dc = prevDC + diff;
  zz[0] = dc;

  let k = 1;
  while (k < 64) {
    const symbol = reader.decodeSymbol(acTree);
    if (symbol === null || symbol === 0x00) break;
    const run = symbol >> 4;
    const size = symbol & 0x0f;
    k += run;
    if (size === 0) {
      k++;
      continue;
    }
    if (k >= 64) break;
    const val = reader.receiveAndExtend(size);
    zz[ZIGZAG[k]] = val;
    k++;
  }

  // Dequantize & IDCT
  const block = new Float32Array(64);
  for (let i = 0; i < 64; i++) {
    block[i] = zz[i] * qTable[i];
  }
  return { pixels: idct2D(block), dc };
}

function idct2D(block) {
  const out = new Float32Array(64);
  const temp = new Float32Array(64);

  // 1D IDCT on rows
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      let sum = 0;
      for (let u = 0; u < 8; u++) {
        const cu = u === 0 ? 0.7071067811865475 : 1;
        sum += cu * block[y * 8 + u] * Math.cos(((2 * x + 1) * u * Math.PI) / 16);
      }
      temp[y * 8 + x] = 0.5 * sum;
    }
  }

  // 1D IDCT on cols
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 8; y++) {
      let sum = 0;
      for (let v = 0; v < 8; v++) {
        const cv = v === 0 ? 0.7071067811865475 : 1;
        sum += cv * temp[v * 8 + x] * Math.cos(((2 * y + 1) * v * Math.PI) / 16);
      }
      out[y * 8 + x] = 0.5 * sum + 128;
    }
  }
  return out;
}

export function decodeJpeg() {
  const maxH = Math.max(...components.map(c => c.h));
  const maxV = Math.max(...components.map(c => c.v));
  const mcuW = maxH * 8;
  const mcuH = maxV * 8;
  const mcusX = Math.ceil(width / mcuW);
  const mcusY = Math.ceil(height / mcuH);

  // Setup planes for Y, Cb, Cr
  const planes = components.map(c => ({
    comp: c,
    scan: scanComponents.find(sc => sc.id === c.id),
    w: mcusX * c.h * 8,
    h: mcusY * c.v * 8,
    data: new Float32Array(mcusX * c.h * 8 * mcusY * c.v * 8),
    prevDC: 0
  }));

  const reader = new BitReader(buf, scanDataOffset);
  let mcuCount = 0;

  for (let my = 0; my < mcusY; my++) {
    for (let mx = 0; mx < mcusX; mx++) {
      if (restartInterval > 0 && mcuCount > 0 && mcuCount % restartInterval === 0) {
        reader.reset();
        for (const p of planes) p.prevDC = 0;
      }
      mcuCount++;

      for (const p of planes) {
        const qTable = qTables[p.comp.qId];
        const dcTree = hTablesDC[p.scan.dcTable];
        const acTree = hTablesAC[p.scan.acTable];

        for (let cv = 0; cv < p.comp.v; cv++) {
          for (let ch = 0; ch < p.comp.h; ch++) {
            const { pixels, dc } = decodeBlock(reader, dcTree, acTree, qTable, p.prevDC);
            p.prevDC = dc;

            const blockX = (mx * p.comp.h + ch) * 8;
            const blockY = (my * p.comp.v + cv) * 8;
            for (let py = 0; py < 8; py++) {
              for (let px = 0; px < 8; px++) {
                const idx = (blockY + py) * p.w + (blockX + px);
                p.data[idx] = pixels[py * 8 + px];
              }
            }
          }
        }
      }
    }
  }

  // Convert YCbCr to RGBA
  const yPlane = planes[0];
  const cbPlane = planes[1];
  const crPlane = planes[2];

  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const yVal = yPlane.data[y * yPlane.w + x];
      // Cb and Cr subsampling
      const cbX = Math.floor(x * cbPlane.comp.h / maxH);
      const cbY = Math.floor(y * cbPlane.comp.v / maxV);
      const cbVal = cbPlane ? cbPlane.data[cbY * cbPlane.w + cbX] - 128 : 0;
      const crVal = crPlane ? crPlane.data[cbY * crPlane.w + cbX] - 128 : 0;

      // Color conversion
      let r = yVal + 1.402 * crVal;
      let g = yVal - 0.344136 * cbVal - 0.714136 * crVal;
      let b = yVal + 1.772 * cbVal;

      r = Math.max(0, Math.min(255, Math.round(r)));
      g = Math.max(0, Math.min(255, Math.round(g)));
      b = Math.max(0, Math.min(255, Math.round(b)));

      const outIdx = (y * width + x) * 4;
      rgba[outIdx] = r;
      rgba[outIdx + 1] = g;
      rgba[outIdx + 2] = b;
      rgba[outIdx + 3] = 255;
    }
  }

  return { width, height, rgba };
}
