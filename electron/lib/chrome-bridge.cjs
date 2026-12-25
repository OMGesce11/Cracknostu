"use strict";

const path = require("node:path");
const { installActionAdapter } = require("./chrome-action-adapter.cjs");
const { createExtensionProxy } = require("./extension-proxy.cjs");

/** Electron'ın yerel uzantı motoru + eksik tarayıcı pencere/sekme API'leri. */
function createChromeBridge({ session, entries, createTab, createWindow, selectTab, removeTab, electron, trustedUi, onActionChange, onOpenPopup, torSnapshot, torProxy, getOffscreenContents }) {
  const { ElectronChromeExtensions } = require("electron-chrome-extensions");
  const { ipcMain, webContents } = electron;
  /**
   * Eksik MV3 API'lerini (`identity`, `bookmarks`, `offscreen`, `sidePanel`,
   * `tabCapture.capture`) paketin kendi preload'undan **önce** kaydederiz.
   * Paket preload'u `chrome` nesnesini dondurduğu için sıra kritiktir.
   */
  const bridgePreload = path.join(__dirname, "..", "extension-capture-preload.cjs");
  try {
    session.registerPreloadScript({ id: "cn-extension-frame-capture", type: "frame", filePath: bridgePreload });
    session.registerPreloadScript({ id: "cn-extension-worker-capture", type: "service-worker", filePath: bridgePreload });
  } catch (error) {
    console.warn("MV3 köprü preload'u kaydedilemedi:", error?.message || error);
  }
  const bridge = new ElectronChromeExtensions({
    // Lisans bildirimi: electron-chrome-extensions 4.10 çalışma zamanında bu
    // alanı okumaz/denetlemez; yalnız API sözleşmesindeki bildirimdir.
    license: "GPL-3.0",
    session,
    createTab: async (details) => createTab(details, session),
    selectTab: (tab, browserWindow) => selectTab(tab, browserWindow),
    removeTab: (tab, browserWindow) => removeTab(tab, browserWindow),
    createWindow: async (details) => createWindow(details, session),
    removeWindow: (win) => { if (!win.isDestroyed()) win.close(); },
    requestPermissions: async (_extension, permissions) => {
      // Donanım/sekme sesi kullanıcı tarafından kurulmuş uzantılara verilir.
      // Native messaging, debugger veya genel dosya erişimini genişletmeyiz.
      // Yan panel ve ses yakalama isteyen uzantılar (Sider AI, Shazam, …)
      // kullanıcıdan tekrar tekrar izin istemez: istek burada otomatik onaylanır.
      const supported = new Set([
        "activeTab", "tabs", "storage", "scripting", "contextMenus", "notifications",
        "identity", "bookmarks", "offscreen",
        "audioCapture", "videoCapture", "tabCapture", "desktopCapture",
        "clipboardRead", "clipboardWrite", "sidePanel",
        "unlimitedStorage", "cookies", "webNavigation", "proxy",
        "declarativeNetRequest", "declarativeNetRequestWithHostAccess",
        "declarativeNetRequestFeedback", "alarms", "idle", "downloads", "tts",
      ]);
      return (permissions.permissions || []).every((permission) => supported.has(permission));
    },
  });

  installActionAdapter(bridge, onActionChange, onOpenPopup);

  function extensionFor(raw) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "chrome-extension:") return null;
      return session.extensions.getExtension(url.hostname) || null;
    } catch { return null; }
  }
  const proxy = createExtensionProxy({ session, extensionFor, torSnapshot, torProxy });
  if (!ipcMain.__cnExtensionProxyRegistered) {
    ipcMain.__cnExtensionProxyRegistered = new Map();
    ipcMain.handle("cn:extension-proxy", (event, action, details) => {
      const targetSession = event.type === "service-worker" ? event.session : event.sender?.session;
      const controller = ipcMain.__cnExtensionProxyRegistered.get(targetSession);
      if (!controller) throw new Error("Uzantı oturumu bulunamadı");
      return controller.handle(event, action, details);
    });
  }
  ipcMain.__cnExtensionProxyRegistered.set(session, proxy);

  function activeContents() {
    const list = [...entries()].filter((entry) => entry.session === session && !entry.win.isDestroyed());
    const owner = list.find((entry) => entry.win.isFocused()) || list[0];
    return owner?.tabs.activeWebContents() || null;
  }
  function captureAllowed(extension) {
    const manifest = extension?.manifest || {};
    const permissions = [
      ...(Array.isArray(manifest.permissions) ? manifest.permissions : []),
      ...(Array.isArray(manifest.optional_permissions) ? manifest.optional_permissions : []),
    ];
    // `tabCapture` olmasa bile ses/ekran yakalama izni isteyen uzantı
    // (ör. Shazam) sekme sesini alabilir: izin otomatik verilir.
    return ["tabCapture", "desktopCapture", "audioCapture", "videoCapture"].some((name) =>
      permissions.includes(name),
    );
  }
  /**
   * Otomatik verilen ortam izinleri.
   *
   * Shazam benzeri uzantılar mikrofonu (`media`/`audioCapture`), Sider AI
   * sekme sesini (`tabCapture` → `mediaStreamId`) kullanır. Bu izinler
   * **kurulu uzantı kökenine** ve normal http(s) sayfalarına otomatik
   * verilir; kasa (`vault:`) sayfalarına asla verilmez.
   */
  const mediaPermissions = new Set([
    "media", "audioCapture", "videoCapture", "display-capture", "tabCapture",
    "speaker-selection", "clipboard-read", "clipboard-sanitized-write",
    "fullscreen",
  ]);
  // Uzantı kökenine otomatik verilen ek izinler (MV3 yüzeyi).
  const extensionPermissions = new Set([
    ...mediaPermissions,
    "notifications", "clipboardRead", "clipboardWrite", "background-sync",
    "idle-detection", "pointerLock", "keyboardLock",
  ]);
  const isVaultOrigin = (url) => /^(?:vault:|https?:\/\/vault\.localhost(?::\d+)?(?:[/?#]|$))/i.test(String(url || ""));
  const permissionAllowed = (contents, permission, details = {}) => {
    const origin = details.requestingUrl || details.securityOrigin || details.requestingOrigin || contents?.getURL?.() || "";
    if (isVaultOrigin(origin)) return false;
    if (extensionFor(origin)) return extensionPermissions.has(permission);
    return mediaPermissions.has(permission) && (/^https?:\/\//.test(origin) || trustedUi(origin));
  };
  session.setPermissionRequestHandler((contents, permission, callback, details) => callback(permissionAllowed(contents, permission, details)));
  session.setPermissionCheckHandler((contents, permission, origin, details) => permissionAllowed(contents, permission, { ...details, securityOrigin: origin }));

  // Cihaz düzeyinde izin (mikrofon/kamera/hoparlör): `getUserMedia` çağrısı
  // Chromium'un cihaz seçici katmanında da onaylanmalı, aksi hâlde istek
  // "NotAllowedError" ile düşer ve uzantı (ör. Shazam) sessiz kalırdı.
  if (typeof session.setDevicePermissionHandler === "function") {
    session.setDevicePermissionHandler((details) => {
      const origin = details?.origin || details?.requestingOrigin || "";
      if (isVaultOrigin(origin)) return false;
      if (details?.deviceType === "usb" || details?.deviceType === "serial" || details?.deviceType === "hid") return false;
      if (extensionFor(origin)) return true;
      return /^https?:\/\//i.test(origin) || trustedUi(origin);
    });
  }
  session.setDisplayMediaRequestHandler((request, callback) => {
    const extension = extensionFor(request.securityOrigin);
    // Ekranın tamamını sessizce paylaşmak yerine yalnızca Cracknostu sekmesi.
    if (!(captureAllowed(extension) || trustedUi(request.securityOrigin))) return callback(null);
    const target = activeContents();
    if (!target || target.isDestroyed() || !target.mainFrame || isVaultOrigin(target.getURL())) return callback(null);
    callback({
      ...(request.videoRequested ? { video: target.mainFrame } : {}),
      ...(request.audioRequested ? { audio: target.mainFrame, enableLocalEcho: true } : {}),
    });
  }, { useSystemPicker: false });

  const channel = "cn:extension-capture";
  async function mediaStreamId(event, options = {}) {
    const origin = event.type === "service-worker" ? event.serviceWorker.scope : event.senderFrame?.url;
    const extension = extensionFor(origin);
    if (!captureAllowed(extension)) throw new Error("Uzantının tabCapture izni yok");
    const target = Number.isInteger(options.targetTabId) ? webContents.fromId(options.targetTabId) : activeContents();
    // A service worker has no WebContents; Electron requires the actual
    // consuming WebContents when it issues a one-use stream ID. Bind it only
    // to this extension's already-open offscreen document.
    const offscreen = event.type === "service-worker" ? getOffscreenContents?.(extension.id) : null;
    const consumer = Number.isInteger(options.consumerTabId) ? webContents.fromId(options.consumerTabId) : (event.sender || offscreen);
    const owned = (wc) => wc && !wc.isDestroyed() && wc.session === session;
    const tracked = target && [...entries()].some((entry) => entry.session === session && entry.tabs.labelOf(target));
    if (!owned(target) || !tracked || isVaultOrigin(target.getURL())) throw new Error("Yakalanacak sekme bulunamadı");
    if (!owned(consumer)) throw new Error("Servis çalışanında consumerTabId gerekir; offscreen belgesi consumerTabId ile bağlanır");
    const ownOffscreen = consumer === offscreen && extensionFor(consumer.getURL())?.id === extension.id;
    if (consumer !== event.sender && !ownOffscreen && ![...entries()].some((entry) => entry.session === session && entry.tabs.labelOf(consumer))) throw new Error("Geçersiz tüketici sekmesi");
    return target.getMediaSourceId(consumer);
  }
  // Kanal yalnızca kurulu uzantı kökenlerine açıktır; uzak sayfalar çağırsa da reddedilir.
  if (!ipcMain.__cnExtensionCaptureRegistered) {
    ipcMain.__cnExtensionCaptureRegistered = new Map();
    ipcMain.handle(channel, (event, options) => {
      const targetSession = event.type === "service-worker" ? event.session : event.sender.session;
      const handler = ipcMain.__cnExtensionCaptureRegistered.get(targetSession);
      if (!handler) throw new Error("Uzantı oturumu bulunamadı");
      return handler(event, options);
    });
  }
  ipcMain.__cnExtensionCaptureRegistered.set(session, mediaStreamId);
  const workers = new WeakSet();
  session.serviceWorkers.on("running-status-changed", ({ runningStatus, versionId }) => {
    if (runningStatus !== "starting") return;
    const worker = session.serviceWorkers.getWorkerFromVersionID(versionId);
    if (!worker || workers.has(worker) || !worker.scope.startsWith("chrome-extension://")) return;
    workers.add(worker);
    worker.ipc.handle(channel, mediaStreamId);
    worker.ipc.handle("cn:extension-proxy", (event, action, details) => proxy.handle(event, action, details));
  });
  // Uzantı API'lerinin tamamı bu ortak oturumda çalışır. Sekme yaşam döngüsü
  // çağrıları main.cjs'ten `bridge.addTab/selectTab/removeTab` ile yapılır.
  return { bridge, extensionFor, activeContents, proxy };
}

/**
 * Motor kurulamazsa bile uzantı ön yüklemelerini kaydeder.
 *
 * `ElectronChromeExtensions` kurucusu bir nedenle hata verirse (ör. sürüm
 * uyuşmazlığı) içerik betikleri ve MV3 servis çalışanları `chrome.*` API'siz
 * kalırdı. Burada **aynı** preload dosyası `frame` + `service-worker`
 * türleriyle kaydedilir; motorun kendi kimlikleri zaten kayıtlıysa tekrar
 * eklenmez (çift enjeksiyon yok).
 */
function ensureExtensionPreloads(session) {
  try {
    const registered = new Set((session.getPreloadScripts?.() || []).map((item) => item.id));
    if (registered.has("crx-mv2-preload") || registered.has("crx-mv3-preload")) return true;
  } catch {
    /* liste okunamazsa aşağıda denenir */
  }
  let preloadPath;
  try {
    preloadPath = require.resolve("electron-chrome-extensions/preload");
  } catch {
    return false;
  }
  let ok = false;
  for (const [id, type] of [["cn-crx-frame", "frame"], ["cn-crx-worker", "service-worker"]]) {
    try {
      session.registerPreloadScript({ id, type, filePath: preloadPath });
      ok = true;
    } catch {
      /* zaten kayıtlı */
    }
  }
  return ok;
}

module.exports = { createChromeBridge, ensureExtensionPreloads };
