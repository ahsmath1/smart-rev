// Zero-dependency PNG icon generator using Node built-in zlib.
// Run with: npm run icons
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function renderIcon(size, maskable = false) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = maskable ? 0 : size * 0.22;

  const setPixel = (x, y, r, g, b, a = 255) => {
    const idx = y * (size * 4 + 1) + 1 + x * 4;
    raw[idx] = r;
    raw[idx + 1] = g;
    raw[idx + 2] = b;
    raw[idx + 3] = a;
  };

  const inRoundedRect = (x, y, rx, ry, rw, rh, rad) => {
    if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
    const cx = Math.min(Math.max(x, rx + rad), rx + rw - rad);
    const cy = Math.min(Math.max(y, ry + rad), ry + rh - rad);
    return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= rad * rad;
  };

  const scale = maskable ? 0.64 : 0.78;
  const bookW = size * 0.29 * scale;
  const bookH = size * 0.48 * scale;
  const bookY = (size - bookH) / 2;
  const leftX = size / 2 - bookW;
  const rightX = size / 2;

  // Checkmark segments in normalized coordinates
  const distToSeg = (px, py, x1, y1, x2, y2) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy)));
    const projX = x1 + t * dx;
    const projY = y1 + t * dy;
    return Math.hypot(px - projX, py - projY);
  };

  const c1x = rightX + bookW * 0.23;
  const c1y = bookY + bookH * 0.52;
  const c2x = rightX + bookW * 0.44;
  const c2y = bookY + bookH * 0.66;
  const c3x = rightX + bookW * 0.8;
  const c3y = bookY + bookH * 0.36;
  const stroke = Math.max(2, size * 0.036 * scale);

  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter type None
    for (let x = 0; x < size; x++) {
      if (!maskable && !inRoundedRect(x, y, 0, 0, size - 1, size - 1, radius)) {
        setPixel(x, y, 0, 0, 0, 0);
        continue;
      }
      // Background #0F766E
      let r = 15, g = 118, b = 110;

      if (inRoundedRect(x, y, leftX, bookY, bookW, bookH, size * 0.05 * scale)) {
        r = 255; g = 255; b = 255;
        // Subtle lines on left page
        const lineH = size * 0.03 * scale;
        const padX = bookW * 0.22;
        if (
          (y > bookY + bookH * 0.28 && y < bookY + bookH * 0.28 + lineH && x > leftX + padX && x < leftX + bookW - padX) ||
          (y > bookY + bookH * 0.48 && y < bookY + bookH * 0.48 + lineH && x > leftX + padX && x < leftX + bookW - padX) ||
          (y > bookY + bookH * 0.68 && y < bookY + bookH * 0.68 + lineH && x > leftX + padX && x < leftX + bookW * 0.68)
        ) {
          r = 160; g = 205; b = 200;
        }
      } else if (inRoundedRect(x, y, rightX, bookY, bookW, bookH, size * 0.05 * scale)) {
        // Right page #CCFBF1
        r = 204; g = 251; b = 241;
        const d1 = distToSeg(x, y, c1x, c1y, c2x, c2y);
        const d2 = distToSeg(x, y, c2x, c2y, c3x, c3y);
        if (d1 <= stroke || d2 <= stroke) {
          r = 15; g = 118; b = 110;
        }
      }

      // Spine subtle divider
      if (Math.abs(x - size / 2) <= Math.max(1, size * 0.004) && y >= bookY + bookH * 0.06 && y <= bookY + bookH * 0.94) {
        r = 15; g = 118; b = 110;
      }

      setPixel(x, y, r, g, b, 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const outDir = resolve(process.cwd(), 'public');
mkdirSync(outDir, { recursive: true });
writeFileSync(resolve(outDir, 'pwa-192x192.png'), renderIcon(192, false));
writeFileSync(resolve(outDir, 'pwa-512x512.png'), renderIcon(512, false));
writeFileSync(resolve(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
writeFileSync(resolve(outDir, 'apple-touch-icon.png'), renderIcon(180, false));
console.log('Generated PNG icons in public/.');
