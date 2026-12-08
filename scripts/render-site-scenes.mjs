/**
 * Hero piksel sahnelerini **PNG olarak** render eder (tarayıcı gerekmez).
 *
 * `site/scenes.js` tarayıcı ve Node'da aynı kodu çalıştırır. Burada küçük bir
 * canvas taklidi (`fillRect`, `stroke`, `globalAlpha`) ve saf Node `zlib` ile
 * PNG yazıcı var; böylece sahnelerin gerçek pikselleri gözle kontrol edilebilir.
 *
 *   node scripts/render-site-scenes.mjs            # docs/site-scene-*.png
 *   node scripts/render-site-scenes.mjs --scale 2  # daha büyük kopya
 */

import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// `site/scenes.js` UMD'dir: tarayıcıda `window.CracknostuScenes` olur. Node'da
// paket "type": "module" olduğu için ESM olarak yüklenir ve globali doldurur.
await import(pathToFileURL(path.join(root, "site", "scenes.js")).href);
const scenes = globalThis.CracknostuScenes;

/* ------------------------------------------------------------------ *
 * Küçük canvas taklidi
 * ------------------------------------------------------------------ */

const parseColor = (value) => {
  if (typeof value !== "string") return [255, 0, 255, 1];
  const text = value.trim();
  if (text.startsWith("#")) {
    const raw = text.slice(1);
    const full = raw.length === 3 ? raw.split("").map((c) => c + c).join("") : raw;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
      full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1,
    ];
  }
  const match = text.match(/rgba?\(([^)]+)\)/i);
  if (!match) return [255, 0, 255, 1];
  const parts = match[1].split(/[,/\s]+/).filter(Boolean).map(Number);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0, parts.length > 3 ? parts[3] : 1];
};

class Context {
  constructor(canvas) {
    this.canvas = canvas;
    this.fillStyle = "#000";
    this.strokeStyle = "#000";
    this.lineWidth = 1;
    this.globalAlpha = 1;
    this._path = [];
  }

  clearRect(x, y, w, h) {
    const { width, height, data } = this.canvas;
    const x0 = Math.max(0, Math.round(x));
    const y0 = Math.max(0, Math.round(y));
    const x1 = Math.min(width, Math.round(x + w));
    const y1 = Math.min(height, Math.round(y + h));
    for (let px = x0; px < x1; px += 1) {
      for (let py = y0; py < y1; py += 1) {
        const i = (py * width + px) * 4;
        data[i] = 0;
        data[i + 1] = 0;
        data[i + 2] = 0;
        data[i + 3] = 0;
      }
    }
  }

  _blend(x, y, color, alpha) {
    const { width, height, data } = this.canvas;
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const [r, g, b, a] = color;
    const src = a * alpha;
    if (src <= 0) return;
    const i = (y * width + x) * 4;
    const dstA = data[i + 3] / 255;
    const outA = src + dstA * (1 - src);
    if (outA <= 0) return;
    data[i] = Math.round((r * src + data[i] * dstA * (1 - src)) / outA);
    data[i + 1] = Math.round((g * src + data[i + 1] * dstA * (1 - src)) / outA);
    data[i + 2] = Math.round((b * src + data[i + 2] * dstA * (1 - src)) / outA);
    data[i + 3] = Math.round(outA * 255);
  }

  fillRect(x, y, w, h) {
    const color = parseColor(this.fillStyle);
    const { width, height } = this.canvas;
    const x0 = Math.max(0, Math.floor(x));
    const y0 = Math.max(0, Math.floor(y));
    const x1 = Math.min(width, Math.ceil(x + w));
    const y1 = Math.min(height, Math.ceil(y + h));
    for (let px = x0; px < x1; px += 1) {
      for (let py = y0; py < y1; py += 1) this._blend(px, py, color, this.globalAlpha);
    }
  }

  beginPath() {
    this._path = [];
  }

  moveTo(x, y) {
    this._path.push([Math.round(x), Math.round(y)]);
  }

  lineTo(x, y) {
    this._path.push([Math.round(x), Math.round(y)]);
  }

  stroke() {
    const color = parseColor(this.strokeStyle);
    for (let i = 1; i < this._path.length; i += 1) {
      const [x0, y0] = this._path[i - 1];
      const [x1, y1] = this._path[i];
      const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let s = 0; s <= steps; s += 1) {
        const x = Math.round(x0 + ((x1 - x0) * s) / steps);
        const y = Math.round(y0 + ((y1 - y0) * s) / steps);
        this._blend(x, y, color, this.globalAlpha);
      }
    }
  }

  fill() {}

  save() {}

  restore() {}
}

class Canvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
    this._ctx = new Context(this);
  }

  getContext() {
    return this._ctx;
  }
}

/* ------------------------------------------------------------------ *
 * PNG yazıcı (RGB, 8bit, filtre 0)
 * ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

const crc32 = (buffer) => {
  let crc = 0xffffffff;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const chunk = (type, data) => {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([length, body, crc]);
};

function encodePng(canvas, scale = 1) {
  const { width, height, data } = canvas;
  const W = width * scale;
  const H = height * scale;
  const raw = Buffer.alloc((W * 3 + 1) * H);
  let offset = 0;
  for (let y = 0; y < H; y += 1) {
    raw[offset] = 0; // filtre: yok
    offset += 1;
    const srcY = Math.floor(y / scale);
    for (let x = 0; x < W; x += 1) {
      const srcX = Math.floor(x / scale);
      const i = (srcY * width + srcX) * 4;
      const alpha = data[i + 3] / 255;
      // Saydam alanlar site arka planına göre doldurulur (#090C12).
      raw[offset] = Math.round(data[i] * alpha + 9 * (1 - alpha));
      raw[offset + 1] = Math.round(data[i + 1] * alpha + 12 * (1 - alpha));
      raw[offset + 2] = Math.round(data[i + 2] * alpha + 18 * (1 - alpha));
      offset += 3;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit derinliği
  ihdr[9] = 2; // renk türü: RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ *
 * Render
 * ------------------------------------------------------------------ */

const scaleArg = process.argv.indexOf("--scale");
const scale = scaleArg > -1 ? Math.max(1, Number(process.argv[scaleArg + 1]) || 1) : 2;
const outDir = path.join(root, "docs");
mkdirSync(outDir, { recursive: true });

const W = 480;
const H = 270; // 16:9, hero ile aynı oran

let frames = 0;
for (const item of scenes.list) {
  const canvas = new Canvas(W, H);
  const ctx = canvas.getContext("2d");
  const scene = scenes.create(item.id);
  scene.build(ctx, W, H);
  // Tarayıcıda her karede statik katman yeniden çizilir; burada da aynısını
  // yapıyoruz (yoksa yağmur/kar çizgileri üst üste birikir).
  const base = Uint8ClampedArray.from(canvas.data);
  // Animasyonun oturmasını bekle: 0 → 3 sn arası kareler
  for (let t = 0; t < 3; t += 1 / 12) {
    canvas.data.set(base);
    scene.frame(ctx, W, H, t);
  }
  canvas.data.set(base);
  scene.frame(ctx, W, H, 3);
  const file = path.join(outDir, `site-scene-${item.id}.png`);
  writeFileSync(file, encodePng(canvas, scale));
  frames += 1;
  console.log(`✓ ${file}  (${W * scale}×${H * scale}, ${scene.label})`);
}

console.log(`${frames} sahne render edildi.`);
