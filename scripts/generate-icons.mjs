import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const PUBLIC_DIR = path.resolve(process.cwd(), 'public');
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

// Build favicon.svg
const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="12" fill="#0b1120"/>
  <path d="M16 8v48M32 8v48M48 8v48M8 16h48M8 32h48M8 48h48" stroke="#1e293b" stroke-width="1.5"/>
  <rect x="10" y="10" width="44" height="44" rx="8" stroke="#22d3ee" stroke-width="3" fill="none"/>
  <text x="32" y="39" text-anchor="middle" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="20" font-weight="700" fill="#f8fafc">SS</text>
</svg>
`;
fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');

// CRC32 for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

// Simple 5x7 bitmap font for 'S'
const GLYPHS = {
  S: [
    '01111',
    '10000',
    '10000',
    '01110',
    '00001',
    '00001',
    '11110',
  ],
};

function renderIconPng(size) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  const bg = [11, 17, 32, 255]; // #0b1120
  const grid = [30, 41, 59, 255]; // #1e293b
  const accent = [34, 211, 238, 255]; // #22d3ee
  const fg = [248, 250, 252, 255]; // #f8fafc

  const pad = Math.round(size * 0.14);
  const border = Math.max(3, Math.round(size * 0.045));
  const step = Math.max(8, Math.round(size / 8));

  const setPixel = (x, y, rgba) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const idx = y * stride + 1 + x * 4;
    raw[idx] = rgba[0];
    raw[idx + 1] = rgba[1];
    raw[idx + 2] = rgba[2];
    raw[idx + 3] = rgba[3];
  };

  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0; // filter type 0
    for (let x = 0; x < size; x += 1) {
      const onGrid = x % step === 0 || y % step === 0;
      const inFrameX = x >= pad && x < size - pad;
      const inFrameY = y >= pad && y < size - pad;
      const onBorder =
        inFrameX &&
        inFrameY &&
        (x < pad + border ||
          x >= size - pad - border ||
          y < pad + border ||
          y >= size - pad - border);
      if (onBorder) {
        setPixel(x, y, accent);
      } else if (onGrid) {
        setPixel(x, y, grid);
      } else {
        setPixel(x, y, bg);
      }
    }
  }

  // Draw crisp SS glyph centered
  const scale = Math.max(2, Math.floor((size * 0.42) / 7));
  const charW = 5 * scale;
  const charH = 7 * scale;
  const gap = Math.max(2, Math.floor(scale * 1.5));
  const totalW = charW * 2 + gap;
  const startX = Math.floor((size - totalW) / 2);
  const startY = Math.floor((size - charH) / 2);

  for (const [ci, ch] of ['S', 'S'].entries()) {
    const pattern = GLYPHS[ch];
    const ox = startX + ci * (charW + gap);
    for (let gy = 0; gy < 7; gy += 1) {
      for (let gx = 0; gx < 5; gx += 1) {
        if (pattern[gy][gx] !== '1') continue;
        for (let dy = 0; dy < scale; dy += 1) {
          for (let dx = 0; dx < scale; dx += 1) {
            setPixel(ox + gx * scale + dx, startY + gy * scale + dy, fg);
          }
        }
      }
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

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [192, 512]) {
  const filePath = path.join(PUBLIC_DIR, `pwa-${size}x${size}.png`);
  fs.writeFileSync(filePath, renderIconPng(size));
}

console.log('Generated public/favicon.svg, public/pwa-192x192.png, public/pwa-512x512.png');
