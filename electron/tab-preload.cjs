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
 * Uzak sayfalar **hiçbir IPC yetkisi görmez**: bu dosyada yalnızca ana süreçten
 * betik listesi alınır, sayfaya köprü açılmaz.
 */

const { ipcRenderer, webFrame } = require("electron");

(function inject() {
  let bundle = { scripts: [], extensions: [] };

  try {
    bundle = ipcRenderer.sendSync("cn:tab-bundle", { url: location.href }) || bundle;
  } catch {
    bundle = { scripts: [], extensions: [] };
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
