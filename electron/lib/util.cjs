"use strict";

/**
 * Electron arka ucu için ortak yardımcılar.
 *
 * Bu modül **Electron'a bağımlı değildir**: düz Node testlerinde doğrudan
 * `require` edilebilir. Bu yüzden dosya yolları ve zaman damgaları burada
 * toplanır; `main.cjs` yalnızca Electron nesnelerini yönetir.
 */

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

/* ------------------------------------------------------------------ */
/* Dosya sistemi                                                       */
/* ------------------------------------------------------------------ */

/** Klasörü (varsa dokunmadan) oluşturur. */
function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/** JSON dosyasını okur; yoksa/bozuksa `fallback` döner. */
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

/**
 * JSON dosyasını **atomik** yazar (tmp + rename).
 *
 * Yazma sırasında süreç öldürülse bile yarım dosya kalmaz: okuyucu ya eski
 * ya da yeni içeriği görür.
 */
function writeJson(file, value) {
  const text = JSON.stringify(value, null, 2);
  writeFileAtomic(file, text);
}

/** Metni atomik yazar; `mode` verilirse izinler buna çekilir (0600). */
function writeFileAtomic(file, text, mode) {
  ensureDir(path.dirname(file));
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, text, mode ? { mode } : undefined);
  if (mode) {
    try {
      fs.chmodSync(tmp, mode);
    } catch {
      /* Windows: izinler devralınır. */
    }
  }
  fs.renameSync(tmp, file);
}

/* ------------------------------------------------------------------ */
/* Zaman                                                               */
/* ------------------------------------------------------------------ */

/** ISO 8601 (saniye duyarlığında, `Z` ile) — Rust `now_iso` ile aynı biçim. */
function nowIso(date = new Date()) {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Milisaniye damgası (kimlik üretiminde kullanılır). */
function nowMs() {
  return Date.now();
}

/** Basit bekleme (polling döngülerinde). */
function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/* ------------------------------------------------------------------ */
/* Adres / alan adı                                                    */
/* ------------------------------------------------------------------ */

/** Alan adını (küçük harf, port ve kullanıcı bilgisi olmadan) çıkarır. */
function hostOf(raw) {
  if (!raw) return "";
  const text = String(raw).trim();
  const withoutScheme = text.includes("://") ? text.split("://")[1] : text;
  const authority = withoutScheme.split(/[/?#]/)[0] || "";
  const withoutUser = authority.includes("@") ? authority.split("@").pop() : authority;
  const host = withoutUser.split(":")[0] || "";
  return host.replace(/\.$/, "").toLowerCase();
}

/** Kartlarda gösterilen site adı: `www.` atılır. */
function siteOf(raw) {
  return hostOf(raw).replace(/^www\./, "");
}

/**
 * Kullanıcı girdisini adrese çevirir.
 *
 * Şema yoksa `https://` varsayılır. Yalnızca `http`, `https` ve çevrimdışı
 * kasa şeması (`vault://`) kabul edilir; diğerleri açık hata verir.
 */
function parseUrlInput(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) throw new Error("Adres boş olamaz");

  const candidate = trimmed.includes("://") ? trimmed : `https://${trimmed}`;
  let url;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("Geçersiz adres");
  }

  const scheme = url.protocol.replace(/:$/, "");
  if (scheme === "http" || scheme === "https" || scheme === "vault") return url;
  throw new Error(`Desteklenmeyen protokol: ${scheme}`);
}

/** Reklam/izleme alan adları: adres çubuğuna **asla** yazılmaz. */
const AD_HOSTS = [
  "googlesyndication.com",
  "doubleclick.net",
  "googleadservices.com",
  "googletagmanager.com",
  "googletagservices.com",
  "adservice.google.",
  "2mdn.net",
  "scorecardresearch.com",
  "sodar",
  "adsafeprotected.com",
];

function isAdHost(host) {
  const lower = String(host || "").toLowerCase();
  return AD_HOSTS.some((ad) => lower.includes(ad));
}

/**
 * Gezinmenin adres çubuğuna yazılıp yazılmayacağını belirler
 * (`src-tauri/src/browser.rs → address_for` ile birebir aynı kurallar).
 *
 * 1. yalnızca `http`/`https`,
 * 2. reklam/izleme alan adı değil,
 * 3. mevcut belgeyle aynı köken.
 */
function addressFor(target, current) {
  let url;
  try {
    url = new URL(target);
  } catch {
    return null;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  if (url.hostname && isAdHost(url.hostname)) return null;

  if (current) {
    let previous = null;
    try {
      previous = new URL(current);
    } catch {
      previous = null;
    }
    if (previous) {
      const same =
        previous.protocol === url.protocol &&
        previous.hostname === url.hostname &&
        previous.port === url.port;
      if (!same) return null;
    }
  }

  return url.toString();
}

/* ------------------------------------------------------------------ */
/* Panel geometrisi                                                    */
/* ------------------------------------------------------------------ */

/**
 * Panel dikdörtgenini **güvenli alana** kırpar.
 *
 * * `topInset` — araç çubuğu + sekme şeridinin alt kenarı; panel bu çizginin
 *   üstüne çıkamaz (araç çubuğu hiçbir koşulda örtülmez).
 * * `bounds` — pencerenin mantıksal iç boyutu `{width, height}`; sağdan ve
 *   alttan taşma kırpılır.
 *
 * Sığmayan (2 px'den küçük) panel için `null` döner.
 */
function clampPaneArea(area, topInset, bounds) {
  const { x, y, width, height } = area || {};
  if (![x, y, width, height].every((value) => Number.isFinite(value))) return null;

  const top = Number.isFinite(topInset) ? Math.max(0, topInset) : 0;
  const left = Math.max(0, x);
  const topEdge = Math.max(top, y);

  const maxRight = bounds && Number.isFinite(bounds.width) ? Math.max(bounds.width, left) : left + Math.max(0, width);
  const maxBottom = bounds && Number.isFinite(bounds.height) ? Math.max(bounds.height, topEdge) : topEdge + Math.max(0, height);

  const clippedWidth = Math.min(width, maxRight - left);
  const clippedHeight = Math.min(height, maxBottom - topEdge);

  if (clippedWidth < 2 || clippedHeight < 2) return null;

  // `y` yukarı yuvarlanır: 0,4 px'lik DPI kayması bile çubuğun üstüne çıkmaz.
  return {
    x: Math.ceil(left),
    y: Math.ceil(topEdge),
    width: Math.floor(clippedWidth),
    height: Math.floor(clippedHeight),
  };
}

/* ------------------------------------------------------------------ */
/* Kriptografi yardımcıları                                            */
/* ------------------------------------------------------------------ */

function toHex(bytes) {
  return Buffer.from(bytes).toString("hex");
}

function fromHex(raw) {
  const clean = String(raw || "").trim();
  if (clean.length % 2 !== 0) throw new Error("Onaltılık uzunluk geçersiz");
  if (!/^[0-9a-fA-F]*$/.test(clean)) throw new Error("Onaltılık çözülemedi");
  return Buffer.from(clean, "hex");
}

function randomBytes(length) {
  return crypto.randomBytes(length);
}

function sha256Hex(input) {
  return crypto.createHash("sha256").update(input).digest("hex");
}

/* ------------------------------------------------------------------ */
/* Güvenlik: kimlik / dosya adı                                        */
/* ------------------------------------------------------------------ */

function isSafeId(id) {
  return Boolean(id) && id.length <= 96 && /^[A-Za-z0-9_-]+$/.test(id);
}

function isSafeFile(name) {
  return Boolean(name) && name.length <= 96 && !name.includes("..") && /^[A-Za-z0-9._-]+$/.test(name);
}

module.exports = {
  ensureDir,
  readJson,
  writeJson,
  writeFileAtomic,
  nowIso,
  nowMs,
  delay,
  hostOf,
  siteOf,
  parseUrlInput,
  isAdHost,
  addressFor,
  clampPaneArea,
  toHex,
  fromHex,
  randomBytes,
  sha256Hex,
  isSafeId,
  isSafeFile,
  AD_HOSTS,
};
