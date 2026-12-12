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

  /* ------------------------------------------------------------------ *
   * İmleç galerileri: tek tıkla "Cracknostu İmleci Yap"
   *
   * Sayfa yalnızca `data-cn-cursor-request` özniteliği + `cn:cursor-request`
   * olayı yazar; bu izole dünya alan adını doğrular, ana süreç dosyayı indirir
   * ve `cursor-download` olayıyla arayüze (otomatik uygulama) bildirir.
   * ------------------------------------------------------------------ */
  const CURSOR_HOSTS = ["sweezy-cursors.com", "cursors-4u.com"];
  const CURSOR_REQUEST_ATTR = "data-cn-cursor-request";
  const CURSOR_PROGRESS_ATTR = "data-cn-cursor-progress";
  const cursorHost = String(location.hostname || "").toLowerCase();
  const isCursorHost = (host) =>
    CURSOR_HOSTS.some((base) => host === base || host.endsWith(`.${base}`));

  if (isCursorHost(cursorHost)) {
    let lastRequest = 0;

    const publish = (payload) => {
      const value = payload && typeof payload === "object" ? payload : {};
      try {
        const root = document.documentElement;
        if (root && typeof root.setAttribute === "function") {
          root.setAttribute(CURSOR_PROGRESS_ATTR, JSON.stringify(value));
        }
      } catch {
        /* yok sayılır */
      }
      try {
        window.dispatchEvent(new CustomEvent("cn:cursor-progress", { detail: value }));
      } catch {
        /* yok sayılır */
      }
    };

    const send = async (payload) => {
      if (!payload || typeof payload !== "object") return;
      let target;
      try {
        target = new URL(String(payload.url || ""));
      } catch {
        return;
      }
      if (!/^https?:$/.test(target.protocol) || !isCursorHost(target.hostname.toLowerCase())) return;
      const name = String(payload.name || "").trim().slice(0, 120);
      const id = `cur-${Date.now().toString(36)}-${(lastRequest += 1)}`;
      publish({ id, stage: "loading" });
      try {
        const result = await ipcRenderer.invoke("cn:apply-cursor", {
          id,
          url: target.href,
          name,
          source: location.href,
        });
        if (!result || result.ok !== true) {
          publish({ id, stage: "error", message: String(result?.error || "İmleç indirilemedi") });
        }
      } catch (error) {
        publish({ id, stage: "error", message: String(error?.message || error || "İmleç indirilemedi") });
      }
    };

    const readAttribute = () => {
      try {
        const root = document.documentElement;
        if (!root || typeof root.getAttribute !== "function") return;
        const raw = root.getAttribute(CURSOR_REQUEST_ATTR) || "";
        if (!raw) return;
        root.removeAttribute(CURSOR_REQUEST_ATTR);
        const payload = JSON.parse(raw);
        if (payload && typeof payload === "object") void send(payload);
      } catch {
        /* geçersiz istek yok sayılır */
      }
    };

    window.addEventListener("cn:cursor-request", readAttribute);
    ipcRenderer.on("cn:cursor-progress", (_event, payload) => publish(payload));

    try {
      const observer = new MutationObserver(readAttribute);
      const watch = () => {
        if (!document.documentElement) return;
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: [CURSOR_REQUEST_ATTR],
        });
        readAttribute();
      };
      if (document.documentElement) watch();
      else document.addEventListener("DOMContentLoaded", watch, { once: true });
    } catch {
      /* gözlemci kurulamazsa olay yolu yine çalışır */
    }
  }

  /* ------------------------------------------------------------------ *
   * YouTube oynatıcı içi indirici (yt-dlp) köprüsü
   *
   * Yalnızca **youtube.com** sayfalarında, yalnızca ana çerçevede kurulur.
   * Sayfa (ana dünya) `data-cn-ytdlp-request` özniteliği veya
   * `cn:ytdlp-request` olayıyla istek yazar; burada kalite ve adres yeniden
   * doğrulanır ve sabit kanala (`cn:ytdlp-download`) iletilir. İlerleme ters
   * yönde `cn:ytdlp-progress` olayı + öznitelik olarak döner. Sayfaya hiçbir
   * IPC yüzeyi verilmez.
   * ------------------------------------------------------------------ */
  const YT_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"];
  const YT_REQUEST_ATTR = "data-cn-ytdlp-request";
  const YT_PROGRESS_ATTR = "data-cn-ytdlp-progress";
  const YT_QUALITIES = ["1080", "720", "audio"];

  (function setupYoutubeDownloader() {
    let mainFrame = true;
    try {
      mainFrame = window.top === window;
    } catch {
      mainFrame = false;
    }
    if (!mainFrame || YT_HOSTS.indexOf(location.hostname) === -1) return;

    let lastId = "";

    const send = function (payload) {
      if (!payload || typeof payload !== "object") return false;
      const quality = String(payload.quality || "");
      if (YT_QUALITIES.indexOf(quality) === -1) return false;
      let url = "";
      try {
        url = new URL(String(payload.url || location.href));
      } catch {
        return false;
      }
      if (!/^https?:$/.test(url.protocol)) return false;
      if (YT_HOSTS.indexOf(url.hostname) === -1) return false;
      const id = String(payload.id || `cn-${Date.now().toString(36)}`).slice(0, 60);
      if (id === lastId) return false;
      lastId = id;
      try {
        ipcRenderer.send("cn:ytdlp-download", {
          id,
          quality,
          url: url.href,
          title: String(payload.title || document.title || "").slice(0, 200),
        });
        return true;
      } catch {
        return false;
      }
    };

    const readAttribute = function () {
      try {
        const root = document.documentElement;
        if (!root || typeof root.getAttribute !== "function") return;
        const raw = root.getAttribute(YT_REQUEST_ATTR) || "";
        if (!raw) return;
        root.removeAttribute(YT_REQUEST_ATTR);
        send(JSON.parse(raw));
      } catch {
        /* geçersiz JSON yok sayılır */
      }
    };

    const publish = function (payload) {
      try {
        const root = document.documentElement;
        if (root && typeof root.setAttribute === "function") {
          root.setAttribute(YT_PROGRESS_ATTR, JSON.stringify(payload || {}));
        }
      } catch {
        /* yoksay */
      }
      try {
        window.dispatchEvent(new CustomEvent("cn:ytdlp-progress", { detail: payload || {} }));
      } catch {
        /* yoksay */
      }
    };

    ipcRenderer.on("cn:ytdlp-progress", (_event, payload) => publish(payload));

    window.addEventListener("cn:ytdlp-request", (event) => {
      send(event.detail);
    });

    try {
      const observer = new MutationObserver(readAttribute);
      const watch = () => {
        if (!document.documentElement) return;
        observer.observe(document.documentElement, {
          attributes: true,
          attributeFilter: [YT_REQUEST_ATTR],
        });
        readAttribute();
      };
      if (document.documentElement) watch();
      else document.addEventListener("DOMContentLoaded", watch, { once: true });
    } catch {
      /* gözlemci kurulamazsa olay yolu yine çalışır */
    }
  })();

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
