"use strict";

/**
 * Arayüz ön yüklemesi — **Tauri v2 sözleşmesi**.
 *
 * `src/` içindeki tüm kod `@tauri-apps/api` üzerinden `invoke(...)` çağırır.
 * O kütüphane tek bir şey bekler: `window.__TAURI_INTERNALS__.invoke(cmd, args)`.
 * Bu dosya o sözleşmeyi Electron IPC'sine bağlar; böylece React arayüzünde
 * **tek satır bile değişmeden** 85+ komut Chromium tarafında çalışır:
 *
 * ```
 *  invoke("seal_put", { collection, data })
 *    → __TAURI_INTERNALS__.invoke
 *      → ipcRenderer.invoke("cn:invoke", "seal_put", {…})
 *        → main.cjs COMMANDS.seal_put  (AES-256-GCM)
 * ```
 *
 * Olaylar (`listen`) da aynı yolu izler: Tauri `plugin:event|listen` komutunu
 * çağırır, geri çağırma numarası `transformCallback` ile üretilir ve ana süreç
 * `cn:event` kanalıyla yükü bu numaraya geri gönderir.
 *
 * Güvenlik: `contextIsolation: true`. Sayfa yalnızca aşağıdaki **dar** yüzeyi
 * görür; `require`, `process` veya dosya sistemi erişimi yoktur.
 */

const { contextBridge, ipcRenderer, webFrame } = require("electron");

/** Tauri'nin geri çağırma kayıt defteri (id → fn). */
const callbacks = new Map();
let nextId = 1;

/** Sayfaya verilen olay nesnesi: Tauri `Event<T>` ile aynı alanlar. */
function deliver(payload) {
  if (!payload || typeof payload !== "object") return;
  const entry = callbacks.get(payload.id);
  if (!entry) return;
  try {
    entry.fn({ event: payload.event, id: payload.id, payload: payload.payload });
  } catch {
    /* arayüz hatası ana süreci etkilemez */
  }
  if (entry.once) callbacks.delete(payload.id);
}

ipcRenderer.on("cn:event", (_event, payload) => deliver(payload));

const internals = {
  /** Tauri komutunu çalıştırır (komutlar `electron/main.cjs` içinde). */
  invoke: (cmd, args, _options) => ipcRenderer.invoke("cn:invoke", String(cmd), args ?? {}),

  /** Sayfadan gelen bir işlevi kaydeder; numarasını döndürür. */
  transformCallback: (callback, once = false) => {
    const id = nextId++;
    if (typeof callback === "function") callbacks.set(id, { fn: callback, once: Boolean(once) });
    return id;
  },

  /** Diskteki dosyayı `asset://` adresine çevirir (arka plan videosu). */
  convertFileSrc: (filePath, _protocol = "asset") =>
    `asset://localhost/${encodeURIComponent(String(filePath ?? ""))}`,

  /** Tauri'nin pencere/webview meta bilgisi (bazı modüller okur). */
  metadata: {
    currentWindow: { label: "main" },
    currentWebview: { windowLabel: "main", label: "main" },
  },
};

const eventInternals = {
  /** Tauri'nin olay eklentisi bu kancayı çağırır; ek iş gerekmez. */
  unregisterListener: () => {},
  emit: (event, payload) => ipcRenderer.invoke("cn:invoke", "plugin:event|emit", { event, payload }),
};

const dialogShim = {
  open: (options) => internals.invoke("plugin:dialog|open", { options }),
  save: (options) => internals.invoke("plugin:dialog|save", { options }),
  message: async () => null,
  ask: async () => false,
  confirm: async () => false,
};

contextBridge.exposeInMainWorld("__TAURI_INTERNALS__", internals);
contextBridge.exposeInMainWorld("__TAURI_EVENT_PLUGIN_INTERNALS__", eventInternals);

// Tauri'nin `@tauri-apps/plugin-dialog` paketi bu globali bekler.
contextBridge.exposeInMainWorld("__TAURI_DIALOG__", dialogShim);

/** Kabuk bilgisi: arayüz "Electron mı Tauri mi" ayrımını gerektiğinde okur. */
contextBridge.exposeInMainWorld("cracknostuShell", {
  kind: "electron",
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
});

// İlk çizimden önce arayüz hazır olsun: `__TAURI_INTERNALS__` yukarıda tanımlı.
webFrame.executeJavaScript("window.__CRACKNOSTU_SHELL__ = 'electron';").catch(() => {});
