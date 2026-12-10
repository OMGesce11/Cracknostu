"use strict";

/**
 * Çevrimdışı arşiv paketleyici.
 *
 * HTML içindeki CSS, JS, font, resim ve video/ses kaynaklarını **kasa
 * klasörünün içine** (`assets/`) indirir; belgedeki adresleri yerel göreli
 * yollara çevirir. Böylece sayfa ağ olmadan açılır, medya `Range` istekleriyle
 * ileri/geri sarılabilir.
 *
 * Sınırlar (dürüstçe):
 *  • DRM korumalı içerik, `blob:`/MSE ile üretilen akışlar ve canlı yayınlar
 *    kopyalanamaz; bu kaynaklar arşivde yer almaz.
 *  • Yalnızca belgeye **doğrudan bağlı** kaynaklar alınır (derin JS fetch
 *    grafiği değil). Sunucu tarafından üretilen içerik çevrimdışı çalışmaz.
 */

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

const MAX_ASSET_BYTES = 512 * 1024 * 1024;
const MAX_TOTAL_BYTES = 1536 * 1024 * 1024;
const MAX_ASSETS = 400;

const MIME_EXT = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/svg+xml": "svg",
  "image/x-icon": "ico",
  "text/css": "css",
  "text/javascript": "js",
  "application/javascript": "js",
  "application/x-javascript": "js",
  "text/html": "html",
  "font/woff": "woff",
  "font/woff2": "woff2",
  "font/ttf": "ttf",
  "font/otf": "otf",
  "application/font-woff": "woff",
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/ogg": "ogv",
  "video/quicktime": "mov",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/wav": "wav",
  "audio/mp4": "m4a",
};

const EXT_MIME = Object.fromEntries(
  Object.entries(MIME_EXT).map(([mime, ext]) => [ext, mime]),
);
Object.assign(EXT_MIME, { jpeg: "image/jpeg", m4v: "video/mp4", ogv: "video/ogg", ttf: "font/ttf", otf: "font/otf", webmanifest: "application/manifest+json" });

const SKIP_SCHEMES = /^(?:blob:|javascript:|about:|chrome-extension:|moz-extension:|data:text\/html)/i;

function extensionFromUrl(raw) {
  try {
    const pathname = new URL(raw).pathname;
    const match = /\.([a-z0-9]{2,5})$/i.exec(pathname);
    return match ? match[1].toLowerCase() : "";
  } catch {
    return "";
  }
}

function extFromMime(mime, fallback = "bin") {
  const clean = String(mime || "").split(";")[0].trim().toLowerCase();
  return MIME_EXT[clean] || fallback;
}

function mimeFromExt(ext) {
  return EXT_MIME[String(ext || "").toLowerCase()] || "application/octet-stream";
}

function dataUriToBuffer(uri) {
  const comma = uri.indexOf(",");
  if (comma < 0) return null;
  const header = uri.slice(5, comma);
  const body = uri.slice(comma + 1);
  const mime = header.split(";")[0] || "application/octet-stream";
  try {
    const buffer = /;base64/i.test(header)
      ? Buffer.from(body, "base64")
      : Buffer.from(decodeURIComponent(body), "utf8");
    return buffer.length ? { buffer, mime } : null;
  } catch {
    return null;
  }
}

/** CSS `url()` ve `@import` başvurularını bulur. */
function cssReferences(text) {
  const refs = [];
  const urlRe = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
  let match;
  while ((match = urlRe.exec(text))) {
    if (match[2]) refs.push(match[2]);
  }
  const importRe = /@import\s+(?:url\(\s*)?(['"])(.*?)\1/gi;
  while ((match = importRe.exec(text))) {
    if (match[2]) refs.push(match[2]);
  }
  return [...new Set(refs)];
}

function absolute(raw, base) {
  const value = String(raw || "").trim();
  if (!value || value.startsWith("#")) return null;
  if (/^data:/i.test(value)) return value;
  if (SKIP_SCHEMES.test(value)) return null;
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function parseSrcset(value) {
  return String(value || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const [url, ...descriptor] = part.split(/\s+/);
      return { url, descriptor: descriptor.join(" ") };
    });
}

/**
 * Arşivi yazar.
 *
 * @param {object} options
 * @param {string} options.dir Kasa kaydının klasörü.
 * @param {string} options.html Yakalanan belge.
 * @param {string} options.baseUrl Belgenin gerçek adresi (göreli yollar için).
 * @param {(url: string) => Promise<{bytes: Buffer, mime?: string}|null>} options.fetchBinary
 * @param {(url: string) => Promise<string|null>} [options.fetchText]
 * @param {(label: string) => void} [options.onProgress]
 */
async function buildArchive({ dir, html, baseUrl, fetchBinary, fetchText, download, onProgress = () => {} }) {
  const assetsDir = path.join(dir, "assets");
  await fs.promises.mkdir(assetsDir, { recursive: true });

  const saved = new Map(); // mutlak adres → yerel yol
  const cssQueue = []; // { file, url, depth }
  let totalBytes = 0;
  let truncated = false;
  let referenceCount = 0;

  function localName(url, ext) {
    const hash = createHash("sha1").update(url).digest("hex").slice(0, 16);
    return `assets/${hash}.${ext || "bin"}`;
  }

  async function writeAsset(relative, buffer) {
    await fs.promises.writeFile(path.join(dir, relative), buffer, { mode: 0o600 });
    totalBytes += buffer.length;
    return relative;
  }

  async function materialize(raw, { depth = 0, kind = "binary" } = {}) {
    if (!raw) return null;
    const value = raw.trim();
    if (!value || value.startsWith("#")) return null;

    if (/^data:/i.test(value)) {
      const decoded = dataUriToBuffer(value);
      if (!decoded || decoded.buffer.length > MAX_ASSET_BYTES) return null;
      const ext = extFromMime(decoded.mime, "bin");
      const relative = localName(`data:${decoded.buffer.length}:${decoded.mime}:${createHash("sha1").update(value).digest("hex")}`, ext);
      if (saved.has(value)) return saved.get(value);
      saved.set(value, relative);
      await writeAsset(relative, decoded.buffer);
      return relative;
    }

    const url = absolute(value, baseUrl);
    if (!url) return null;
    if (saved.has(url)) return saved.get(url);

    if (saved.size >= MAX_ASSETS || totalBytes >= MAX_TOTAL_BYTES) {
      truncated = true;
      return null;
    }

    const hash = createHash("sha1").update(url).digest("hex").slice(0, 16);
    let bytes = null;
    let mime = "";

    if (typeof download === "function") {
      // Büyük MP4/medya diske **akışla** yazılır; bellek şişmez.
      const temp = path.join(assetsDir, `${hash}.part`);
      try {
        const streamed = await download(url, temp);
        if (!streamed || !streamed.size) {
          await fs.promises.rm(temp, { force: true });
          return null;
        }
        if (streamed.size > MAX_ASSET_BYTES) {
          await fs.promises.rm(temp, { force: true });
          return null;
        }
        mime = streamed.mime || "";
        const ext = extFromMime(mime, extensionFromUrl(url) || "bin");
        const relative = localName(url, ext);
        await fs.promises.rename(temp, path.join(dir, relative));
        totalBytes += streamed.size;
        saved.set(url, relative);
        referenceCount += 1;
        if (depth < 2 && ext === "css" && typeof fetchText === "function") {
          let text = await fs.promises.readFile(path.join(dir, relative), "utf8");
          const nested = cssReferences(text);
          for (const ref of nested) {
            const resolved = absolute(ref, url);
            if (!resolved || /^data:/i.test(resolved)) continue;
            const local = await materialize(resolved, { depth: depth + 1 });
            if (local) text = text.split(ref).join(local);
          }
          await fs.promises.writeFile(path.join(dir, relative), text, "utf8");
        }
        return relative;
      } catch {
        await fs.promises.rm(temp, { force: true }).catch(() => {});
        return null;
      }
    }

    try {
      const fetched = await fetchBinary(url);
      if (fetched && fetched.bytes && fetched.bytes.length) {
        bytes = fetched.bytes;
        mime = fetched.mime || "";
      }
    } catch {
      bytes = null;
    }
    if (!bytes || !bytes.length) return null;
    if (bytes.length > MAX_ASSET_BYTES) return null;

    mime = mime || mimeFromExt(extensionFromUrl(url));
    const ext = extFromMime(mime, extensionFromUrl(url) || "bin");
    const relative = localName(url, ext);
    saved.set(url, relative);
    await writeAsset(relative, bytes);
    referenceCount += 1;

    if (depth < 2 && ext === "css" && typeof fetchText === "function") {
      let text = bytes.toString("utf8");
      const nested = cssReferences(text);
      for (const ref of nested) {
        const resolved = absolute(ref, url);
        if (!resolved || /^data:/i.test(resolved)) continue;
        const local = await materialize(resolved, { depth: depth + 1 });
        if (local) text = text.split(ref).join(local);
      }
      await fs.promises.writeFile(path.join(dir, relative), text, "utf8");
    }
    return relative;
  }

  async function rewriteCssText(text, cssUrl) {
    const refs = cssReferences(text);
    let output = text;
    for (const ref of refs) {
      const resolved = absolute(ref, cssUrl);
      if (!resolved) {
        if (/^data:/i.test(ref)) continue;
        output = output.split(ref).join("about:blank");
        continue;
      }
      const local = await materialize(resolved, { depth: 1 });
      if (local) output = output.split(ref).join(local);
    }
    return output;
  }

  /* ---------- Belge etiketleri ---------- */

  const ATTRS = {
    script: ["src"],
    link: ["href"],
    img: ["src", "srcset"],
    source: ["src", "srcset"],
    video: ["src", "poster"],
    audio: ["src"],
    input: ["src"],
    embed: ["src"],
    object: ["data"],
  };

  const skipTag = /^(script|style|textarea|title)$/i;
  const tagRe = /<([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g;
  let output = "";
  let cursor = 0;

  const tags = [...html.matchAll(tagRe)];
  for (const match of tags) {
    const [whole, rawName, rawAttrs] = match;
    const name = rawName.toLowerCase();
    output += html.slice(cursor, match.index);
    cursor = match.index + whole.length;

    if (name === "base") continue;
    if (name === "meta") {
      // Yenileme/CSP meta'ları arşivde anlamsız ya da zararlı.
      if (/http-equiv\s*=\s*["']?(refresh|content-security-policy)/i.test(whole)) continue;
      output += whole;
      continue;
    }
    // Yalnızca bilinen taşıyıcı etiketlerin ilgili öznitelikleri değişir.
    if (!ATTRS[name]) {
      output += whole;
      continue;
    }

    // Değersiz (boolean) doğrulama öznitelikleri de temizlenir.
    let attrs = rawAttrs.replace(/\s+(?:crossorigin|integrity|nonce|referrerpolicy)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?/gi, "");
    // Arşivde anlamsız ön yükleme/ipucu bağlantıları atılır.
    if (name === "link") {
      const rel = (/rel\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1] || "").toLowerCase();
      if (!["stylesheet", "icon", "shortcut", "apple-touch-icon", "mask-icon"].includes(rel)) {
        continue;
      }
    }
    if (name === "script" && !/\bsrc\s*=/i.test(attrs)) {
      // Satır içi betik korunur (CSP 'unsafe-inline' verir).
      output += whole;
      continue;
    }

    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(\s*=\s*)("([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
    let rebuilt = "";
    let attrCursor = 0;
    let removed = false;

    for (const attrMatch of attrs.matchAll(attrRe)) {
      const [attrWhole, attrName, equals, quoted, dq, sq, loose] = attrMatch;
      rebuilt += attrs.slice(attrCursor, attrMatch.index);
      attrCursor = attrMatch.index + attrWhole.length;
      const lower = attrName.toLowerCase();
      const value = dq ?? sq ?? loose ?? "";

      if (["integrity", "crossorigin", "nonce", "referrerpolicy"].includes(lower)) {
        removed = true; // yerelleştirilen dosyada bu doğrulamalar geçersiz
        continue;
      }
      if (lower === "srcset") {
        const candidates = parseSrcset(value);
        const parts = [];
        for (const candidate of candidates) {
          const local = await materialize(candidate.url);
          if (local) parts.push(`${local}${candidate.descriptor ? ` ${candidate.descriptor}` : ""}`);
        }
        if (!parts.length) { removed = true; continue; }
        rebuilt += `srcset="${parts.join(", ")}"`;
        continue;
      }
      if (!ATTRS[name].includes(lower)) {
        rebuilt += attrWhole;
        continue;
      }
      if (lower === "poster") {
        const local = await materialize(value);
        if (local) rebuilt += `poster="${local}"`;
        else removed = true;
        continue;
      }
      const local = await materialize(value);
      if (local) rebuilt += `${attrName}="${local}"`;
      else removed = true;
    }
    rebuilt += attrs.slice(attrCursor);

    if (name === "link" && !/href\s*=/i.test(rebuilt)) continue;
    if (removed) onProgress("Bazı kaynaklar çevrimdışı alınamadı");
    output += `<${rawName}${rebuilt}>`;
  }
  output += html.slice(cursor);

  /* ---------- Satır içi stil blokları ve style öznitelikleri ---------- */

  const styleBlocks = [...output.matchAll(/<style([^>]*)>([\s\S]*?)<\/style>/gi)];
  for (const block of styleBlocks) {
    const rewritten = await rewriteCssText(block[2], baseUrl);
    if (rewritten !== block[2]) output = output.replace(block[0], block[0].replace(block[2], rewritten));
  }

  // `style="background:url(...)"` — yalnızca url() içeren öznitelikler.
  const styled = [...output.matchAll(/style\s*=\s*("([^"]*)"|'([^']*)')/gi)];
  for (const item of styled) {
    const value = item[2] ?? item[3] ?? "";
    if (!/url\(/i.test(value)) continue;
    const rewritten = await rewriteCssText(value, baseUrl);
    if (rewritten !== value) output = output.replace(item[0], `style="${rewritten}"`);
  }

  /* ---------- CSS @import ile gelen ek dosyalar ---------- */

  // `materialize` indirilen CSS'i zaten yerelleştirir; burada dosya sayısını
  // raporlamak için kuyruğu boşaltıyoruz.
  cssQueue.length = 0;

  return {
    html: output,
    assets: referenceCount,
    bytes: totalBytes,
    truncated,
  };
}

module.exports = {
  buildArchive,
  dataUriToBuffer,
  parseSrcset,
  cssReferences,
  extFromMime,
  mimeFromExt,
  MAX_ASSET_BYTES,
};
