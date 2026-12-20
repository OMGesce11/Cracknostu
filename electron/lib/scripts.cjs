"use strict";

/**
 * Sayfalara enjekte edilen betiklerin tek kaynağı.
 *
 * Betiklerin **kendisi** `src-tauri/scripts/` altında durur ve Tauri sürümüyle
 * birebir aynıdır: kalkan, zapper, düzenleyici, bul, temiz okuma, imleçler,
 * turbo, kurtarma ve kasa yakalama. Electron yalnızca bu dosyaları okur ve
 * yapılandırmayı yer tutucuların yerine koyar (`__CN_TURBO_CONFIG__`,
 * `__CN_BLOCKLIST__`, `__CN_PROTECTED__`, `__CN_ID__`, `__CN_CODE__`).
 *
 * Böylece iki kabuk arasında davranış farkı oluşmaz ve testler **aynı** dosyayı
 * denetler.
 */

const fs = require("node:fs");
const path = require("node:path");

const shieldData = require("../data/shield.json");

/**
 * @param {object} options
 * @param {string} options.dir `src-tauri/scripts` klasörünün tam yolu.
 */
function createScripts({ dir, pagesDir = null, filterRules = null }) {
  const cache = new Map();

  /** Electron'a özel sayfa betikleri (`electron/pages/…`). */
  function readPage(name) {
    const base = pagesDir || path.join(__dirname, "..", "pages");
    return fs.readFileSync(path.join(base, name), "utf8");
  }

  function read(name) {
    if (cache.has(name)) return cache.get(name);
    const text = fs.readFileSync(path.join(dir, name), "utf8");
    cache.set(name, text);
    return text;
  }

  /* ---------------- kalkan ---------------- */

  /**
   * `shield_guard.js` — engel listesi ve korunan alan adları gömülür.
   * `filterRules` verilirse canlı filtre listesi de dâhil edilir; verilmezse
   * yerleşik liste kullanılır (Tauri/test varsayılanı).
   */
  function shieldGuard(ghosteryManaged = false, shieldEnabled = true, sitePaused = null) {
    let rules = shieldData.rules;
    if (typeof filterRules === "function") {
      try {
        const current = filterRules();
        if (Array.isArray(current) && current.length) rules = current;
      } catch {
        /* canlı liste okunamazsa yerleşik liste */
      }
    }
    // Üçüncü şahıs kurallarında üçüncü alan `1` olur; sayfa betiği bu
    // kuralı yalnızca istek sayfadan farklı bir alan adına gidiyorsa uygular.
    const list = JSON.stringify(
      rules.map((rule) => (rule.thirdParty ? [rule.domain, rule.category, 1] : [rule.domain, rule.category])),
    );
    const protectedList = JSON.stringify(shieldData.protected);
    return read("shield_guard.js")
      .replace("/*__CN_GHOSTERY_MANAGED__*/", ghosteryManaged ? "ghosteryManaged = true;" : "")
      .replace("/*__CN_SHIELD_DISABLED__*/", shieldEnabled ? "" : "globallyEnabled = false;")
      .replace("/*__CN_SITE_PAUSE__*/", sitePaused === null ? "" : `paused = ${Boolean(sitePaused)};`)
      .replace("__CN_BLOCKLIST__", list)
      .replace("__CN_PROTECTED__", protectedList);
  }

  /* ---------------- turbo + kurtarma ---------------- */

  /** `turbo.js` — sayfa yapılandırması gömülür (`__CN_TURBO_CONFIG__`). */
  function turbo(config) {
    return read("turbo.js").replace("__CN_TURBO_CONFIG__", JSON.stringify(config));
  }

  /** `recovery.js` — aynı yapılandırmayla. */
  function recovery(config) {
    return read("recovery.js").replace("__CN_TURBO_CONFIG__", JSON.stringify(config));
  }

  /* ---------------- eklenti sarmalayıcı ---------------- */

  /**
   * Bir eklenti betiğini sayfaya güvenli biçimde uygular.
   *
   * Sarmalayıcı: aynı eklenti iki kez enjekte edilmez, geri alma kancaları
   * `window.__cnCleanup` altında toplanır, hata site konsoluna basılmaz.
   */
  function wrapExtension(id, code) {
    const idJson = JSON.stringify(String(id));
    return `(function () {
  try {
    var __id = ${idJson};
    window.__cnExt = window.__cnExt || {};
    window.__cnCleanup = window.__cnCleanup || {};
    if (window.__cnExt[__id]) { return; }
    window.__cnExt[__id] = 1;
    var __cleanups = [];
    window.__cnCleanup[__id] = function () {
      for (var i = 0; i < __cleanups.length; i++) {
        try { __cleanups[i](); } catch (e) {}
      }
      delete window.__cnExt[__id];
      delete window.__cnCleanup[__id];
    };
    (function (onCleanup) {
${code}
    })(function (fn) { if (typeof fn === 'function') { __cleanups.push(fn); } });
  } catch (error) {
    try {
      var store = (window.__cnExtErrors = window.__cnExtErrors || {});
      store[${idJson}] = String((error && error.message) || error);
    } catch (ignored) {}
  }
})();`;
  }

  /** Açık eklentilerin geri alma kancalarını çalıştırır (yeniden enjeksiyon öncesi). */
  function cleanupAll() {
    return "try { Object.keys(window.__cnCleanup || {}).forEach(function (key) { try { window.__cnCleanup[key](); } catch (e) {} }); } catch (e) {}";
  }

  /* ---------------- sayfa paketi ---------------- */

  /**
   * Bir sekmenin **belge başı** betikleri (Rust `create_tab_webview` sırası).
   *
   * Sıra korunur: kalkan → zapper → düzenleyici → bul → temiz okuma →
   * imleçler → turbo → kurtarma.
   */
  function pageBundle(config, { youtube = false, ghosteryManaged = false, shieldEnabled = true, sitePaused = null } = {}) {
    const bundle = [
      read("media_pause.js"),
      shieldGuard(ghosteryManaged, shieldEnabled, sitePaused),
      read("zapper.js"),
      read("editor.js"),
      read("find.js"),
      read("reader.js"),
      read("cursors.js"),
      turbo(config),
      recovery(config),
    ];
    // YouTube indirme düğmesi; oynatıcı yanıtlarına müdahale edilmez.
    if (youtube) {
      bundle.push(readPage("youtube_adguard.js"));
      bundle.push(read("youtube_download.js"));
    }
    return bundle;
  }

  return {
    dir,
    read,
    readPage,
    shieldGuard,
    turbo,
    recovery,
    wrapExtension,
    cleanupAll,
    pageBundle,
    shield: shieldData,
  };
}

module.exports = { createScripts, shieldData };
