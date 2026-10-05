import { decodeJpeg } from './jpeg-simple-decoder.mjs';
import { encodePng } from './png-encoder.mjs';
import fs from 'node:fs';

const decoded = decodeJpeg();
console.log(`Decoded image: ${decoded.width}x${decoded.height}`);

// Analyze pixels for blue ink
const { width, height, rgba } = decoded;

let minX = width, minY = height, maxX = 0, maxY = 0;
let blueCount = 0;

// The rubber stamp is black ink, text, rectangle border
// The signature is handwritten in BLUE ballpoint pen over the stamp.
// Blue ballpoint ink characteristics:
// Blue channel is higher than red and green.
// (B - R) > threshold and (B - G) > threshold.
// Also, paper is light grey/white (R, G, B are all high and close to each other: e.g. R>180, G>180, B>180).
// Black stamp ink has low R, G, B and R ~ G ~ B (e.g. R<120, G<120, B<120, |R-B|<30).
// Blue ink has distinct blue tint: B > R + 18, B > G + 12, B > 50, and not pure neutral grey/white.

// Let's create an alpha mask
const mask = new Uint8Array(width * height);

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const idx = (y * width + x) * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];

    // Compute blue dominance
    const maxRG = Math.max(r, g);
    const diff = b - maxRG;
    const diffR = b - r;
    const diffG = b - g;

    // Ink detection
    // Blue ink usually has b > r + 16 && b > g + 10
    // Also avoid white/light paper noise: if r > 210 && g > 210 && b > 210, diff must be stronger
    let isBlue = false;
    if (diffR > 18 && diffG > 12 && b > 55) {
      // It has blue dominance!
      // But stamp black text has low values, let's verify it's not a border edge with slight aberration
      // Check ratio: b / (maxRG + 1)
      const ratio = b / (maxRG + 1);
      if (ratio > 1.15 || diff > 22) {
        isBlue = true;
      }
    }

    if (isBlue) {
      mask[y * width + x] = 255;
      blueCount++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}

console.log(`Blue pixels detected: ${blueCount}`);
console.log(`Bounding box: (${minX}, ${minY}) to (${maxX}, ${maxY})`);
console.log(`Box size: ${maxX - minX + 1} x ${maxY - minY + 1}`);

// Add padding of 15px
const pad = 15;
const cropX1 = Math.max(0, minX - pad);
const cropY1 = Math.max(0, minY - pad);
const cropX2 = Math.min(width - 1, maxX + pad);
const cropY2 = Math.min(height - 1, maxY + pad);

const cropW = cropX2 - cropX1 + 1;
const cropH = cropY2 - cropY1 + 1;

console.log(`Cropped size: ${cropW} x ${cropH}`);

// Build RGBA for cropped area
const croppedRgba = Buffer.alloc(cropW * cropH * 4);

for (let y = 0; y < cropH; y++) {
  const srcY = cropY1 + y;
  for (let x = 0; x < cropW; x++) {
    const srcX = cropX1 + x;
    const srcIdx = (srcY * width + srcX) * 4;
    const dstIdx = (y * cropW + x) * 4;

    const isInk = mask[srcY * width + srcX] === 255;
    if (isInk) {
      // Retain or normalize ink color to an elegant deep blue / royal blue
      // Let's use the actual ink color or slightly enhanced
      const r = rgba[srcIdx];
      const g = rgba[srcIdx + 1];
      const b = rgba[srcIdx + 2];
      
      // Calculate opacity based on color intensity / contrast
      const maxRG = Math.max(r, g);
      const blueDiff = b - maxRG;
      // Alpha smooth
      const alpha = Math.min(255, Math.max(160, Math.round(blueDiff * 6 + 100)));

      // Keep rich navy/royal blue ink color
      croppedRgba[dstIdx] = Math.min(r, 45); // deep blue / navy
      croppedRgba[dstIdx + 1] = Math.min(g, 75);
      croppedRgba[dstIdx + 2] = Math.max(b, 160);
      croppedRgba[dstIdx + 3] = alpha;
    } else {
      croppedRgba[dstIdx] = 0;
      croppedRgba[dstIdx + 1] = 0;
      croppedRgba[dstIdx + 2] = 0;
      croppedRgba[dstIdx + 3] = 0;
    }
  }
}

const png = encodePng(cropW, cropH, croppedRgba);
fs.writeFileSync('public/assinatura-rd.png', png);
console.log('Saved public/assinatura-rd.png, size:', png.length);
