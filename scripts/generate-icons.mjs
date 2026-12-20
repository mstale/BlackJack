import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve('icons');
fs.mkdirSync(OUT_DIR, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  crcTable[i] = c >>> 0;
}
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}
function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

function clamp(v, lo = 0, hi = 1) { return Math.max(lo, Math.min(hi, v)); }
function smoothstep(e0, e1, x) {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}
function blend(dst, r, g, b, a) {
  const aa = clamp(a);
  dst[0] = dst[0] * (1 - aa) + r * aa;
  dst[1] = dst[1] * (1 - aa) + g * aa;
  dst[2] = dst[2] * (1 - aa) + b * aa;
}

// Signed distance for a crisp casino spade emblem in normalized coords [-1..1]
function spadeSDF(x, y) {
  // Invert y so top is negative
  const ax = Math.abs(x);
  // Two lower lobes
  const lobeDist = Math.hypot(ax - 0.195, y - 0.085) - 0.215;
  // Upper pointed body (tapered teardrop)
  const ny = clamp((-y + 0.08) / 0.56);
  const bodyHalfW = 0.41 * Math.pow(1 - ny, 0.72) * smoothstep(-0.02, 0.16, ny + 0.02);
  let tipDist = 1;
  if (y <= 0.12 && y >= -0.49) {
    tipDist = ax - bodyHalfW;
  } else if (y < -0.49) {
    tipDist = Math.hypot(ax, y + 0.49);
  }
  const head = Math.min(lobeDist, tipDist);
  // Tapered stem flaring slightly at bottom
  let stemDist = 1;
  if (y >= 0.08 && y <= 0.44) {
    const t = clamp((y - 0.08) / 0.36);
    const stemW = 0.055 + 0.155 * t * t;
    stemDist = ax - stemW;
  } else if (y > 0.44 && y <= 0.49) {
    stemDist = Math.max(ax - 0.21, y - 0.455);
  }
  return Math.min(head, stemDist);
}

function renderIcon(size) {
  const rgba = new Uint8Array(size * size * 4);
  const px = 2 / size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords centered at (0,0)
      const nx = ((x + 0.5) / size) * 2 - 1;
      const ny = ((y + 0.5) / size) * 2 - 1;
      const r = Math.hypot(nx, ny);

      // Emerald radial wool background (Monte Carlo Emerald)
      const g = clamp(1 - Math.hypot(nx, ny + 0.12) * 0.78);
      const col = [
        8 + g * 18,
        42 + g * 74,
        28 + g * 48
      ];

      // Subtle diagonal felt weave
      const weave = Math.sin((x + y) * 1.15) * 0.5 + 0.5;
      col[0] += (weave - 0.5) * 4;
      col[1] += (weave - 0.5) * 5;
      col[2] += (weave - 0.5) * 3;

      // Outer gold double bezel ring
      const outerRing = 1 - smoothstep(0.012, 0.012 + px * 1.6, Math.abs(r - 0.865));
      const innerRing = 1 - smoothstep(0.008, 0.008 + px * 1.6, Math.abs(r - 0.79));
      const goldShade = 0.82 + 0.22 * (-nx * 0.5 - ny * 0.7);
      const gr = 232 * goldShade;
      const gg = 194 * goldShade;
      const gb = 96 * goldShade;
      blend(col, gr, gg, gb, outerRing * 0.95);
      blend(col, gr, gg, gb, innerRing * 0.55);

      // Subtle casino chip edge ticks on ring
      const ang = Math.atan2(ny, nx);
      const tick = Math.pow(Math.abs(Math.cos(ang * 8)), 10);
      const inBand = smoothstep(0.79, 0.805, r) * (1 - smoothstep(0.845, 0.86, r));
      blend(col, 246, 224, 152, tick * inBand * 0.55);

      // Soft dark drop shadow behind medallion card
      const shadowDist = Math.hypot(Math.max(Math.abs(nx) - 0.36, 0), Math.max(Math.abs(ny - 0.03) - 0.49, 0));
      blend(col, 0, 10, 6, (1 - smoothstep(0.04, 0.19, shadowDist)) * 0.52);

      // Tilted back card in subtle burgundy/gold
      const cosB = Math.cos(-0.22), sinB = Math.sin(-0.22);
      const bx = (nx + 0.09) * cosB - (ny - 0.01) * sinB;
      const by = (nx + 0.09) * sinB + (ny - 0.01) * cosB;
      const bd = Math.hypot(Math.max(Math.abs(bx) - 0.26, 0), Math.max(Math.abs(by) - 0.39, 0)) - 0.055;
      if (bd < px * 2) {
        const a = 1 - smoothstep(-px, px, bd);
        blend(col, 132, 32, 38, a);
        const rim = 1 - smoothstep(0.0, 0.025, Math.abs(bd + 0.012));
        blend(col, 240, 224, 192, rim * a * 0.85);
      }

      // Front ivory Ace of Spades card tilted slightly right
      const cosF = Math.cos(0.11), sinF = Math.sin(0.11);
      const fx = (nx - 0.055) * cosF - (ny + 0.01) * sinF;
      const fy = (nx - 0.055) * sinF + (ny + 0.01) * cosF;
      const fd = Math.hypot(Math.max(Math.abs(fx) - 0.275, 0), Math.max(Math.abs(fy) - 0.41, 0)) - 0.055;
      if (fd < px * 2) {
        const fa = 1 - smoothstep(-px, px, fd);
        // Ivory subtle top-to-bottom sheen
        const sheen = 1 - (fy + 0.45) * 0.06;
        blend(col, 252 * sheen, 246 * sheen, 232 * sheen, fa);
        // Subtle gold inner border
        const ib = Math.hypot(Math.max(Math.abs(fx) - 0.24, 0), Math.max(Math.abs(fy) - 0.375, 0)) - 0.035;
        const ibLine = 1 - smoothstep(0.0, 0.011, Math.abs(ib));
        blend(col, 198, 160, 74, ibLine * fa * 0.55);
        // Crisp spade emblem inside card
        const sd = spadeSDF(fx * 1.65, fy * 1.65 - 0.02);
        const sa = 1 - smoothstep(-px * 1.8, px * 1.8, sd);
        blend(col, 18, 28, 24, sa * fa);
        // Brushed gold tiny diamond center highlight on spade
        const dd = (Math.abs(fx) + Math.abs(fy + 0.04)) - 0.048;
        const da = 1 - smoothstep(-px * 1.4, px * 1.4, dd);
        blend(col, 230, 192, 92, da * sa * fa);
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round(clamp(col[0], 0, 255));
      rgba[idx + 1] = Math.round(clamp(col[1], 0, 255));
      rgba[idx + 2] = Math.round(clamp(col[2], 0, 255));
      rgba[idx + 3] = 255;
    }
  }
  return encodePNG(size, size, rgba);
}

const targets = [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512]
];
for (const [name, size] of targets) {
  const buf = renderIcon(size);
  const full = path.join(OUT_DIR, name);
  fs.writeFileSync(full, buf);
  console.log(`Generated ${name} (${size}x${size}, ${buf.length} bytes)`);
}
