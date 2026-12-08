"use strict";

/**
 * Eklentiler (`extensions.rs` portu).
 *
 * İki tür vardır:
 *  • **Hazır eklentiler** — `src-tauri/scripts/extensions/*.js` dosyalarından
 *    gömülür (reklam engeli, gece modu, YouTube temizliği, video hızı, çeviri,
 *    çerez reddi, yakınlaştırma). Kimlikler kararlıdır.
 *  • **Özel userscript** — kullanıcının URL'den eklediği betikler
 *    (`extensions/scripts/<id>.js`) ve `extensions/extensions.json` dizini.
 *
 * Sayfaya uygulama `scripts.cjs → wrapExtension` ile yapılır: aynı betik iki
 * kez çalışmaz, geri alma kancaları toplanır, hata site konsoluna basılmaz.
 */

const fs = require("node:fs");
const path = require("node:path");

const { ensureDir, isSafeFile, nowIso, readJson, writeFileAtomic, writeJson, hostOf } = require("./util.cjs");

/** Hazır eklentiler (kimlikler **değiştirilmez**). */
const BUILTINS = [
  {
    id: "adblock",
    name: "uBlock Tarzı Reklam & İzleyici Engelleyici",
    description: "Reklam kutularını, izleme piksellerini ve sessiz açılır pencereleri engeller.",
    category: "Gizlilik",
    matches: ["*"],
    file: "adblock.js",
  },
  {
    id: "dark-mode",
    name: "Dark Reader (Her Siteye Akıllı Gece Modu)",
    description: "Sayfayı koyu renklere çevirir; görselleri ve videoları ters çevirmez.",
    category: "Görünüm",
    matches: ["*"],
    file: "dark_mode.js",
  },
  {
    id: "youtube-clean",
    name: "SponsorBlock (YouTube Sponsor Atlama)",
    description: "Video reklamlarını atlar, sponsor bölümlerini SponsorBlock ile geçer.",
    category: "Video",
    matches: ["youtube.com", "youtu.be", "youtube-nocookie.com"],
    file: "youtube_clean.js",
  },
  {
    id: "video-speed",
    name: "HTML5 Video Hızlandırıcı",
    description: "Videoları 1,75× hızda açar; Shift+. / Shift+, ile hız değişir.",
    category: "Video",
    matches: ["*"],
    file: "video_speed.js",
  },
  {
    id: "page-translate",
    name: "Anlık Sayfa Çevirici",
    description: "Tek düğmeyle sayfadaki metinleri Türkçeye çevirir, tek düğmeyle geri alır.",
    category: "Araçlar",
    matches: ["*"],
    file: "page_translate.js",
  },
  {
    id: "cookie-decline",
    name: "Otomatik Çerez Reddedici",
    description: "Çerez bildirimlerinde “reddet / sadece gerekli” seçeneğine basar.",
    category: "Gizlilik",
    matches: ["*"],
    file: "cookie_decline.js",
  },
  {
    id: "zoom-boost",
    name: "Sayfa Yakınlaştırıcı ve Yazı Büyütücü",
    description: "Sayfayı %112 oranında büyütür, küçük yazıları okunur kılar.",
    category: "Görünüm",
    matches: ["*"],
    file: "zoom_boost.js",
  },
];

/** `*`, `*.alan.com` ve tam alan adı eşleşmesi (alt alan adları dâhil). */
function hostMatches(matches, host) {
  const list = Array.isArray(matches) ? matches : [];
  if (!host) return list.some((item) => item === "*");

  return list.some((pattern) => {
    const clean = String(pattern || "").trim().replace(/^\*\./, "").toLowerCase();
    return clean === "*" || host === clean || host.endsWith(`.${clean}`);
  });
}

/* ------------------------------------------------------------------ */
/* Mağaza arama (GreasyFork)                                           */
/* ------------------------------------------------------------------ */

function attr(block, name) {
  const pattern = new RegExp(`${name}="([^"]*)"`, "i");
  const match = block.match(pattern);
  return match ? match[1] : null;
}

function stripTags(text) {
  return String(text || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function htmlUnescape(text) {
  return String(text || "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'");
}

function firstUsize(value) {
  const digits = String(value || "").replace(/[^0-9]/g, "");
  return digits ? Number(digits) : 0;
}

function firstAuthor(value) {
  const text = String(value || "").split(",")[0].trim();
  return text || "Bilinmeyen yazar";
}

/**
 * GreasyFork arama sayfasını sonuçlara çevirir (HTML kütüphanesi gerekmez).
 * Rust `parse_search` ile aynı işaretçileri okur.
 */
function parseSearch(html, limit = 8) {
  const marker = '<li data-script-id="';
  const hits = [];
  let cursor = 0;

  while (hits.length < limit) {
    const offset = html.indexOf(marker, cursor);
    if (offset < 0) break;

    const next = html.indexOf(marker, offset + marker.length);
    const block = html.slice(offset, next < 0 ? html.length : next);
    cursor = offset + marker.length;

    const id = attr(block, "data-script-id");
    if (!id) continue;
    if (hits.some((hit) => hit.id === id)) continue;

    const name = attr(block, "data-script-name") || `Betik ${id}`;
    const codeUrl =
      (attr(block, "data-code-url") || "").startsWith("http")
        ? attr(block, "data-code-url")
        : `https://greasyfork.org/scripts/${id}.user.js`;

    const href = attr(block, "href") || "";
    const url = href.includes("/scripts/")
      ? href.startsWith("http")
        ? href
        : `https://greasyfork.org${href}`
      : `https://greasyfork.org/tr/scripts/${id}`;

    const descriptionIndex = block.indexOf('class="script-description');
    let description = "";
    if (descriptionIndex >= 0) {
      const tail = block.slice(descriptionIndex);
      const open = tail.indexOf(">");
      const close = tail.indexOf("</span>", open + 1);
      if (open >= 0 && close > open) description = stripTags(tail.slice(open + 1, close));
    }

    hits.push({
      id,
      name: htmlUnescape(name).trim().slice(0, 120),
      author: firstAuthor(attr(block, "data-script-authors")),
      installs: firstUsize(attr(block, "data-script-total-installs")),
      url,
      codeUrl,
      description: description.slice(0, 180),
    });
  }

  return hits;
}

/* ------------------------------------------------------------------ */
/* Depo                                                                */
/* ------------------------------------------------------------------ */

/**
 * @param {object} options
 * @param {string} options.dir      `extensions/` klasörü.
 * @param {object} options.scripts  `createScripts(...)` çıktısı.
 */
function createExtensions({ dir, scripts }) {
  const indexPath = path.join(dir, "extensions.json");
  const scriptDir = path.join(dir, "scripts");
  let cache = null;

  function store() {
    if (cache) return cache;
    const raw = readJson(indexPath, null);
    cache = {
      enabled: Array.isArray(raw?.enabled) ? raw.enabled : [],
      scripts: Array.isArray(raw?.scripts) ? raw.scripts : [],
    };
    return cache;
  }

  function persist() {
    writeJson(indexPath, store());
  }

  function invalidate() {
    cache = null;
  }

  function scriptFile(name) {
    return path.join(scriptDir, name);
  }

  function readScript(name) {
    if (!isSafeFile(name)) return null;
    try {
      return fs.readFileSync(scriptFile(name), "utf8");
    } catch {
      return null;
    }
  }

  /** Arayüze dönen kayıt listesi (`ExtensionState`). */
  function list() {
    const current = store();
    const out = BUILTINS.map((builtin) => ({
      id: builtin.id,
      name: builtin.name,
      description: builtin.description,
      kind: "builtin",
      enabled: current.enabled.includes(builtin.id),
      category: builtin.category,
      matches: builtin.matches.slice(),
      origin: "Cracknostu",
      updatedAt: "2026-01-01T00:00:00Z",
    }));

    for (const script of current.scripts) {
      out.push({
        id: script.id,
        name: script.name,
        description: script.description,
        kind: "userscript",
        enabled: Boolean(script.enabled),
        category: "Özel",
        matches: script.matches || ["*"],
        origin: script.origin || "Bilinmeyen kaynak",
        updatedAt: script.updatedAt || "",
      });
    }

    return out;
  }

  function toggle(id, enabled) {
    const current = store();
    if (BUILTINS.some((builtin) => builtin.id === id)) {
      current.enabled = current.enabled.filter((item) => item !== id);
      if (enabled) current.enabled.push(id);
    } else {
      const script = current.scripts.find((item) => item.id === id);
      if (!script) throw new Error("Eklenti bulunamadı");
      script.enabled = Boolean(enabled);
    }
    persist();
    return list();
  }

  function add({ name, matches, code, origin }) {
    const trimmed = String(code || "").trim();
    if (!trimmed) throw new Error("Betik boş olamaz");

    const current = store();
    let id = `user-${Date.now()}`;
    while (current.scripts.some((script) => script.id === id)) id += "x";

    ensureDir(scriptDir);
    writeFileAtomic(scriptFile(`${id}.js`), trimmed);

    const safeName = String(name || "").trim() || "Adsız betik";
    const list_ = Array.isArray(matches) && matches.length ? matches : ["*"];

    current.scripts.push({
      id,
      name: safeName,
      description: `${[...trimmed].length} karakter · userscript`,
      matches: list_,
      origin: String(origin || "").trim() || "Bilinmeyen kaynak",
      enabled: true,
      updatedAt: String(Date.now()),
      file: `${id}.js`,
    });

    persist();
    invalidate();
    return list();
  }

  function remove(id) {
    const current = store();
    const before = current.scripts.length;
    current.scripts = current.scripts.filter((script) => script.id !== id);
    if (current.scripts.length === before) throw new Error("Özel betik bulunamadı");

    try {
      fs.unlinkSync(scriptFile(`${id}.js`));
    } catch {
      /* dosya yoksa sorun değil */
    }
    persist();
    invalidate();
    return list();
  }

  /** Bir alan adı için uygulanacak betikler: `[{ id, code }]`. */
  function scriptsFor(url) {
    const host = hostOf(url);
    if (!host) return [];

    const current = store();
    const out = [];

    for (const builtin of BUILTINS) {
      if (!current.enabled.includes(builtin.id)) continue;
      if (!hostMatches(builtin.matches, host)) continue;
      out.push({ id: builtin.id, code: scripts.read(`extensions/${builtin.file}`) });
    }

    for (const script of current.scripts) {
      if (!script.enabled || !hostMatches(script.matches, host)) continue;
      const code = readScript(script.file || `${script.id}.js`);
      if (code) out.push({ id: script.id, code });
    }

    return out;
  }

  /** Sayfaya uygulanacak birleşik betik (temizleme + enjeksiyon). */
  function applyScript(url) {
    const parts = [scripts.cleanupAll()];
    for (const item of scriptsFor(url)) {
      if (!item.code) continue;
      parts.push(scripts.wrapExtension(item.id, item.code));
    }
    return parts.join("\n");
  }

  return {
    dir,
    list,
    toggle,
    add,
    remove,
    scriptsFor,
    applyScript,
    hostMatches,
  };
}

module.exports = {
  createExtensions,
  parseSearch,
  hostMatches,
  BUILTINS,
  attr,
  stripTags,
  htmlUnescape,
};
