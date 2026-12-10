"use strict";

/**
 * Çevrimdışı Site Kasası (`vault.rs` portu).
 *
 * Her kayıt `vault/<id>/` klasöründe `index.html` + `meta.json` olarak durur ve
 * `vault://localhost/<id>/index.html` adresinden sunulur. Arşiv **statiktir**:
 * belgeye sıkı bir CSP eklenir (betik yok, dış istek yok), böylece çevrimdışı
 * kopya hiçbir izleme yapamaz.
 */

const fs = require("node:fs");
const path = require("node:path");

const { ensureDir, isSafeId, nowIso, readJson, writeFileAtomic, writeJson } = require("./util.cjs");

const SCHEME = "vault";

/** Kasa içindeki düz dosya adı: harf, rakam, `-`, `_`, `.` (yol kaçışı yok). */
function isSafeFile(name) {
  return Boolean(name) && name.length <= 96 && /^[A-Za-z0-9._-]+$/.test(name) && !name.includes("..") && name !== "." && name !== "..";
}
const MAX_HTML_BYTES = 96 * 1024 * 1024;
const MAX_REMOTE_ASSETS = 160;
const MAX_REMOTE_SHEETS = 24;

const TRANSPARENT_PIXEL =
  "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";

/** Arşiv belgesine uygulanan sıkı politika: betik yok, dış istek yok. */
const VAULT_CSP =
  // `sandbox` (allow-scripts): arşiv betiği çalışabilir ama üst pencereyi
  // başka adrese götüremez, form gönderemez; origin opak ve depolamasızdır.
  "sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' data: blob:; " +
  "connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'";

/**
 * Çalışma zamanı adresi. Her kayıt **kendi origin'inde** açılır
 * (`vault://<id>.localhost/index.html`): bir arşivdeki betik diğer arşivlerin
 * depolamasına/çerezlerine erişemez. Kimlik DNS etiketi sınırını aşarsa eski
 * yol biçimine düşer (protokol sunucusu iki biçimi de kabul eder).
 */
function pageUrl(id) {
  if (!isSafeId(id)) throw new Error("Geçersiz kasa kaydı");
  return id.length <= 63
    ? `${SCHEME}://${id.toLowerCase()}.localhost/index.html`
    : `${SCHEME}://localhost/${id}/index.html`;
}

/** Adres çevrimdışı kasa sayfası mı? (TS tarafıyla aynı kural.) */
function isVaultUrl(url) {
  const text = String(url || "");
  if (/^vault:\/\/[a-z0-9_-]+\.localhost(?::\d+)?\//i.test(text)) return true;
  if (/^https?:\/\/[a-z0-9_-]+\.(?:vault\.)?localhost(?::\d+)?\//i.test(text) && /\.localhost\//i.test(text)) return true;
  return (
    text.startsWith("vault://localhost/") ||
    text.startsWith("http://vault.localhost/") ||
    text.startsWith("https://vault.localhost/")
  );
}

/** Kasa adresinden kayıt kimliğini çıkarır. */
function idFromUrl(url) {
  if (!isVaultUrl(url)) return null;
  const text = String(url);
  try {
    const parsed = new URL(text);
    const host = parsed.hostname.toLowerCase();
    if (host !== "localhost" && host !== "vault.localhost") {
      const id = host.split(".")[0];
      if (isSafeId(id)) return id;
    }
  } catch {
    /* yol biçimine düşülür */
  }
  const rest = text.replace(/^[a-z]+:\/\/[^/]+\//i, "");
  const id = rest.split("/")[0];
  return isSafeId(id) ? id : null;
}

function guessMime(url) {
  const lower = String(url).split("?")[0].toLowerCase();
  const ext = lower.slice(lower.lastIndexOf(".") + 1);
  const table = {
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    avif: "image/avif",
    svg: "image/svg+xml",
    ico: "image/x-icon",
    woff: "font/woff",
    woff2: "font/woff2",
    ttf: "font/ttf",
    otf: "font/otf",
    css: "text/css",
    // Arka plan videosu ve sesi `asset://` üzerinden servis edilir; doğru
    // içerik türü olmadan Chromium bazı dosyaları oynatmıyor.
    mp4: "video/mp4",
    m4v: "video/mp4",
    webm: "video/webm",
    ogv: "video/ogg",
    ogg: "audio/ogg",
    mov: "video/quicktime",
    mkv: "video/x-matroska",
    mp3: "audio/mpeg",
    wav: "audio/wav",
    m4a: "audio/mp4",
    js: "text/javascript",
    json: "application/json",
    html: "text/html",
    pdf: "application/pdf",
    txt: "text/plain",
  };
  return table[ext] || "application/octet-stream";
}

function dataUri(mime, bytes) {
  return `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
}

/** `__CN_ASSET_n__` işaretçilerini indirilen `data:` URI'lerle değiştirir. */
async function hydrateAssets(html, misses, fetchBinary) {
  let output = html;
  for (let index = 0; index < misses.length; index += 1) {
    const needle = `__CN_ASSET_${index}__`;
    if (!output.includes(needle)) continue;

    let replacement = TRANSPARENT_PIXEL;
    if (index < MAX_REMOTE_ASSETS) {
      const fetched = await fetchBinary(misses[index]);
      if (fetched && fetched.bytes && fetched.bytes.length) {
        replacement = dataUri(fetched.mime || guessMime(misses[index]), fetched.bytes);
      }
    }
    output = output.split(needle).join(replacement);
  }

  // Kalan tanınmayan işaretçileri de temizle.
  for (let index = misses.length; output.includes(`__CN_ASSET_${index}__`); index += 1) {
    output = output.split(`__CN_ASSET_${index}__`).join(TRANSPARENT_PIXEL);
  }
  return output;
}

/** Okunamayan stil dosyalarını indirip `<head>` sonuna ekler. */
async function appendRemoteSheets(html, sheets, fetchText) {
  let css = "";
  for (const url of sheets.slice(0, MAX_REMOTE_SHEETS)) {
    const text = await fetchText(url);
    if (text) css += `/* ${url} */\n${text}\n`;
  }
  if (!css.trim()) return html;

  const block = `<style data-cracknostu-vault="remote">\n${css}\n</style>`;
  const position = html.toLowerCase().lastIndexOf("</head>");
  if (position < 0) return block + html;
  return html.slice(0, position) + block + html.slice(position);
}

/** Kasa kaydını diske yazar; `VaultEntry` döner. */
function writeArchive({ root, url, title, host, savedAt, html, images = 0, styles = 0, id }) {
  const bytes = Buffer.byteLength(html, "utf8");
  if (bytes > MAX_HTML_BYTES) throw new Error("Sayfa arşiv için fazla büyük");

  ensureDir(root);
  const slugSource = String(host || "sayfa");
  const slug =
    slugSource
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "sayfa";

  let finalId = id || `${slug}-${Date.now()}`;
  let attempt = 1;
  while (fs.existsSync(path.join(root, finalId)) && !id) {
    attempt += 1;
    finalId = `${slug}-${Date.now()}-${attempt}`;
  }
  if (!isSafeId(finalId)) throw new Error("Geçersiz kasa kimliği");

  const entry = {
    id: finalId,
    url: url || "",
    title: (title || "").trim() || host || "Sayfa",
    host: host || "",
    savedAt: savedAt || nowIso(),
    bytes,
    images: Number(images) || 0,
    styles: Number(styles) || 0,
  };

  const dir = path.join(root, finalId);
  ensureDir(dir);
  fs.writeFileSync(path.join(dir, "index.html"), html, "utf8");
  writeJson(path.join(dir, "meta.json"), entry);
  return entry;
}

/**
 * @param {object} options
 * @param {string} options.dir Kasa kök klasörü (`vault/`).
 */
function createVault({ dir }) {
  function entryDir(id) {
    if (!isSafeId(id)) throw new Error("Geçersiz kasa kaydı");
    return path.join(dir, id);
  }

  function entry(id) {
    const file = path.join(entryDir(id), "meta.json");
    const meta = readJson(file, null);
    if (!meta || !meta.id) return null;
    return meta;
  }

  /** Kayıtlı sayfalar (yeniden eskiye). */
  function list() {
    let names = [];
    try {
      names = fs.readdirSync(dir, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name);
    } catch {
      return [];
    }

    const items = [];
    for (const name of names) {
      if (!isSafeId(name)) continue;
      const meta = entry(name);
      if (meta) items.push(meta);
    }
    items.sort((left, right) => String(right.savedAt).localeCompare(String(left.savedAt)));
    return items;
  }

  function remove(id) {
    const target = entryDir(id);
    if (!fs.existsSync(target)) return;
    fs.rmSync(target, { recursive: true, force: true });
  }

  function pageUrlFor(id) {
    if (!fs.existsSync(path.join(entryDir(id), "index.html"))) {
      throw new Error("Kasa kaydı bulunamadı");
    }
    return pageUrl(id);
  }

  /** URL'i birebir eşleşen kaydın kimliği (en eski kimlik kazanır). */
  function idForUrl(url) {
    const wanted = String(url || "").trim().replace(/\/+$/, "");
    if (!wanted) return null;

    const hits = [];
    for (const item of list()) {
      if (String(item.url || "").trim().replace(/\/+$/, "") !== wanted) continue;
      hits.push([item.savedAt, item.id]);
    }
    hits.sort((left, right) => String(left[0]).localeCompare(String(right[0])));
    return hits.length ? hits[0][1] : null;
  }

  /**
   * Protokol isteğini yanıtlar.
   *
   * HTML belgesi CSP ile döner; `assets/` altındaki CSS/JS/font/resim/medya
   * dosyaları `file` olarak döner ve ana süreç bunları **Range** destekli akışla
   * sunar (büyük MP4 ileri/geri sarılabilir).
   */
  function serve(requestUrl) {
    let parsed;
    try {
      parsed = new URL(requestUrl);
    } catch {
      return { status: 400, body: "Bad request", mime: "text/plain" };
    }

    const id = idFromUrl(requestUrl);
    if (!id) return { status: 404, body: "Not found", mime: "text/plain" };

    const hostId = parsed.hostname.toLowerCase().replace(/\.localhost$/, "");
    let rest;
    if (hostId && hostId !== "localhost" && hostId !== "vault.localhost" && hostId !== "vault") {
      rest = parsed.pathname.replace(/^\/+/, "");
    } else {
      rest = parsed.pathname.replace(/^\/+/, "").split("/").slice(1).join("/");
    }
    rest = rest || "index.html";

    const segments = rest.split("/").filter(Boolean);
    if (!segments.length || segments.length > 2) {
      return { status: 400, body: "Bad request", mime: "text/plain" };
    }
    if (segments.some((segment) => !isSafeFile(segment))) {
      return { status: 400, body: "Bad request", mime: "text/plain" };
    }
    if (segments.length === 2 && segments[0] !== "assets") {
      return { status: 404, body: "Not found", mime: "text/plain" };
    }
    // Kök dizinde yalnızca belge sunulur; `meta.json` gibi iç dosyalar kapalı.
    if (segments.length === 1 && segments[0] !== "index.html") {
      return { status: 404, body: "Not found", mime: "text/plain" };
    }

    const file = path.join(entryDir(id), ...segments);
    const isHtml = segments.length === 1 && segments[0].endsWith(".html");
    let body;
    try {
      body = fs.readFileSync(file);
    } catch {
      return { status: 404, body: "Not found", mime: "text/plain" };
    }

    const mime = isHtml ? "text/html; charset=utf-8" : guessMime(segments[segments.length - 1]);
    if (!isHtml) return { status: 200, file, mime };

    const text = body.toString("utf8");
    const withCsp = text.includes("Content-Security-Policy")
      ? text
      : text.replace(/<head([^>]*)>/i, `<head$1><meta http-equiv="Content-Security-Policy" content="${VAULT_CSP}">`);
    return { status: 200, body: withCsp, mime };
  }

  return {
    dir,
    entry,
    list,
    remove,
    pageUrl: pageUrlFor,
    idForUrl,
    serve,
    write: (payload) => writeArchive({ root: dir, ...payload }),
  };
}

module.exports = {
  createVault,
  writeArchive,
  hydrateAssets,
  appendRemoteSheets,
  pageUrl,
  idFromUrl,
  isVaultUrl,
  guessMime,
  dataUri,
  VAULT_CSP,
  TRANSPARENT_PIXEL,
  MAX_REMOTE_ASSETS,
  MAX_HTML_BYTES,
};
