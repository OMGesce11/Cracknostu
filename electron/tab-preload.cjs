"use strict";

/**
 * Sekme ön yüklemesi — belge başında enjeksiyon.
 *
 * Tauri sürümünde `initialization_script` ne yapıyorsa burada `webFrame`
 * yapıyor: sayfanın **kendi betiklerinden önce**, ana dünyada çalışır. Böylece
 * gizlilik kalkanı `fetch`/`XMLHttpRequest`/DOM kaynaklarını ilk istekten
 * önce sarabilir, zapper kuralları ve turbo motoru sayfa yüklenirken hazır olur.
 *
 * `webFrame.executeJavaScript` CSP'den bağımsızdır: `unsafe-eval` izni olmayan
 * sıkı politikalı sitelerde de çalışır (Chromium `eval` yolunu kullanmaz).
 *
 * Uzak sayfalara **genel** bir IPC köprüsü açılmaz. Tek istisna Chrome Web
 * Store'dur: mağaza sayfasındaki "⚡ Cracknostu'ya İndir" düğmesi için
 * `window.__cnCrxInstall(id)` tanımlanır. Bu köprü yalnızca **32 karakterlik
 * uzantı kimliği** kabul eder ve sabit bir kanala (`cn:crx-install`) yazar;
 * ana süreç kimliği yeniden doğrular. İlerleme `CustomEvent`e çevrilir.
 */

const { ipcRenderer, webFrame } = require("electron");

(function inject() {
  let bundle = { scripts: [], extensions: [] };

  try {
    bundle = ipcRenderer.sendSync("cn:tab-bundle", { url: location.href }) || bundle;
  } catch {
    bundle = { scripts: [], extensions: [] };
  }

  /**
   * Chrome Web Store: dar CRX kurulum köprüsü.
   *
   * Sayfa (ana dünya) yalnızca **DOM üzerinden** konuşur; sayfaya hiçbir IPC
   * yüzeyi verilmez:
   *
   * ```
   *  mağaza sayfası  → <html data-cn-crx-request="<32 karakter>"> + Event
   *      → izole dünya (bu ön yükleme) → ipcRenderer.send("cn:crx-install")
   *          → ana süreç kimliği yeniden doğrular
   * ```
   *
   * İlerleme ters yönde `<html data-cn-crx-progress="{…}">` özniteliğiyle
   * yayınlanır; sayfa `CustomEvent` veya özniteliği okuyarak gösterir.
   * Böylece uzak sayfaya **hiçbir** JS köprüsü (izole dünya API'si) açılmaz.
   */
  const STORE_HOSTS = ["chromewebstore.google.com", "chrome.google.com"];
  const REQUEST_ATTR = "data-cn-crx-request";
  const PROGRESS_ATTR = "data-cn-crx-progress";

  if (STORE_HOSTS.indexOf(location.hostname) !== -1) {
    /** Kurulum isteğini ana sürece yazar; kimlik iki tarafta da doğrulanır. */
    const install = function (id) {
      const value = String(id || "");
      if (!/^[a-p]{32}$/.test(value)) return false;
      try {
        ipcRenderer.send("cn:crx-install", { id: value, url: location.href });
        return true;
      } catch {
        return false;
      }
    };

    /** İzole dünya köprüsü (belge başı betikleri için). */
    window.__cnCrxInstall = install;

    // Ana dünyadan gelen istek: öznitelik + `cn:crx-request` olayı.
    const takeRequest = () => {
      const root = document.documentElement;
      if (!root || typeof root.getAttribute !== "function") return "";
      const value = root.getAttribute(REQUEST_ATTR) || "";
      if (value) {
        try {
          root.removeAttribute(REQUEST_ATTR);
        } catch {
          /* yok sayılır */
        }
      }
      return value;
    };

    const handleRequest = () => {
      const id = takeRequest();
      if (/^[a-p]{32}$/.test(id)) install(id);
    };

    try {
      window.addEventListener("cn:crx-request", handleRequest);
    } catch {
      /* yok sayılır */
    }

    const watch = () => {
      try {
        const root = document.documentElement;
        if (!root) return;
        new MutationObserver(handleRequest).observe(root, {
          attributes: true,
          attributeFilter: [REQUEST_ATTR],
        });
        handleRequest();
      } catch {
        /* yok sayılır */
      }
    };
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", watch, { once: true });
    } else {
      watch();
    }

    ipcRenderer.on("cn:crx-progress", (_event, payload) => {
      try {
        const root = document.documentElement;
        if (root && typeof root.setAttribute === "function") {
          root.setAttribute(PROGRESS_ATTR, JSON.stringify(payload || {}));
        }
      } catch {
        /* yok sayılır */
      }
      try {
        window.dispatchEvent(new CustomEvent("cn:crx-progress", { detail: payload || {} }));
      } catch {
        /* yok sayılır */
      }
    });
  }

  const scripts = Array.isArray(bundle.scripts) ? bundle.scripts : [];
  const extensions = Array.isArray(bundle.extensions) ? bundle.extensions : [];

  // 1) Belge başı: kalkan, zapper, düzenleyici, bul, temiz okuma, imleçler,
  //    turbo ve kurtarma (Rust `create_tab_webview` sırasıyla aynı).
  for (const code of scripts) {
    if (!code) continue;
    webFrame.executeJavaScript(code).catch(() => {});
  }

  // 2) Eklentiler: DOM hazır olduğunda uygulanır (Rust `on_page_load` karşılığı).
  if (extensions.length) {
    const wrapper = `(function () {
  function __cnRunExtensions() {
    ${extensions.join("\n")}
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", __cnRunExtensions, { once: true });
  } else {
    __cnRunExtensions();
  }
})();`;
    webFrame.executeJavaScript(wrapper).catch(() => {});
  }
})();
