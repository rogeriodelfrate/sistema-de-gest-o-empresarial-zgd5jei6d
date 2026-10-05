import { deflateRawSync } from 'node:zlib';
import fs from 'node:fs';

// CRC table
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

export function encodePng(width, height, rgbaBuffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdrChunk = createChunk('IHDR', ihdrData);

  const scanlineSize = width * 4;
  const rawData = Buffer.alloc((scanlineSize + 1) * height);
  for (let y = 0; y < height; y++) {
    const rawPos = y * (scanlineSize + 1);
    rawData[rawPos] = 0; // filter 0
    rgbaBuffer.copy(rawData, rawPos + 1, y * scanlineSize, (y + 1) * scanlineSize);
  }

  const compressed = deflateRawSync(rawData, { level: 9 });
  let a = 1, b = 0;
  for (let i = 0; i < rawData.length; i++) {
    a = (a + rawData[i]) % 65521;
    b = (b + a) % 65521;
  }
  const adler = ((b << 16) | a) >>> 0;
  const zlibBuf = Buffer.alloc(2 + compressed.length + 4);
  zlibBuf[0] = 0x78;
  zlibBuf[1] = 0x9c;
  compressed.copy(zlibBuf, 2);
  zlibBuf.writeUInt32BE(adler, 2 + compressed.length);

  const idatChunk = createChunk('IDAT', zlibBuf);
  const iendChunk = createChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

function createChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = data.length;
  const chunk = Buffer.alloc(4 + 4 + len + 4);
  chunk.writeUInt32BE(len, 0);
  typeBuf.copy(chunk, 4);
  data.copy(chunk, 8);
  const crc = crc32(Buffer.concat([typeBuf, data]));
  chunk.writeUInt32BE(crc, 8 + len);
  return chunk;
}
