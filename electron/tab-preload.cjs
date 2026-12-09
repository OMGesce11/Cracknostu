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

  // Chrome Web Store: dar CRX kurulum köprüsü (yalnız kimlik taşır).
  const STORE_HOSTS = ["chromewebstore.google.com", "chrome.google.com"];
  if (STORE_HOSTS.indexOf(location.hostname) !== -1) {
    window.__cnCrxInstall = function (id) {
      const value = String(id || "");
      if (!/^[a-p]{32}$/.test(value)) return false;
      try {
        ipcRenderer.send("cn:crx-install", { id: value, url: location.href });
        return true;
      } catch {
        return false;
      }
    };

    ipcRenderer.on("cn:crx-progress", (_event, payload) => {
      try {
        window.dispatchEvent(new CustomEvent("cn:crx-progress", { detail: payload }));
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
