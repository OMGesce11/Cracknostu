/**
 * Electron ana sürecinin **sahte Electron** ile gerçek çalıştırması.
 *
 * `node --check` yalnız sözdizimine bakar; özelliklerin gerçekten çalıştığını
 * göstermek için bu süit `require("electron")` çağrısını yakalar, asgari ama
 * davranışsal bir taklit verir (pencere, oturum, protokol, IPC, WebContentsView)
 * ve `electron/main.cjs`'i **yükler**. Sonra IPC üzerinden gerçek komutlar
 * çağrılır:
 *
 *   • `vault_save` → dosyalar diske yazıldı mı?
 *   • `vault://localhost/<id>/index.html` protokolü içerik + CSP döndürüyor mu?
 *   • `seal_put/seal_list` → AES-256-GCM gidiş-dönüşü IPC üzerinden çalışıyor mu?
 *   • `tab_sync` → `WebContentsView` doğru dikdörtgene yerleşiyor mu (boşluk yok)?
 *   • `memory_set` → RAM modu diske yazılıyor ve yeniden başlatma bildiriliyor mu?
 *   • `cn:tab-bundle` senkron kanalı betikleri sayfaya veriyor mu?
 *
 * Ekran (X11) gerekmez; Chromium hiç başlatılmaz.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Module from "node:module";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), "cn-runtime-"));

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* ------------------------------------------------------------------ */
/* Sahte Electron                                                     */
/* ------------------------------------------------------------------ */

const switches = [];
const handlers = new Map(); // ipcMain.handle
const listeners = new Map(); // ipcMain.on
const protocolHandlers = new Map(); // protocol.handle
const windows = [];
const views = [];
let storage = {};

/** Arayüze giden mesajlar (`webContents.send`). */
const sends = [];

/** Sahte `NativeImage`: `capturePage()` sonucu. */
const fakeImage = {
  isEmpty: () => false,
  getSize: () => ({ width: 1360, height: 900 }),
  resize() {
    return this;
  },
  toJPEG: () => Buffer.from("fakejpeg", "utf8"),
};

/** Sahte sayfa: kasa yakalama sonucu. */
const fakeHtml = "<!doctype html><html><head><title>Kayıt</title></head><body>gövde</body></html>";
const fakePage = {
  b64: Buffer.from(fakeHtml, "utf8").toString("base64"),
  meta: { url: "https://example.com/makale", title: "Kayıt", inlined: 1, styles: 1, misses: [], missedSheets: [] },
};

/** Bilinmeyen üyeleri sessizce yutan sahte webContents. */
function fakeContents(label = "main") {
  const base = {
    id: Math.floor(Math.random() * 1e6),
    label,
    session: null,
    executeJavaScript: async (code) => {
      const src = String(code);
      base.__executed = String(base.__executed || "") + src;
      // Kasa yakalama protokolü (CAPTURE_BOOTSTRAP → CAPTURE_STATE → parça parça base64)
      if (src.includes("__cnVaultHtmlB64 ? window.__cnVaultHtmlB64.length")) return fakePage.b64.length;
      const slice = src.match(/__cnVaultHtmlB64\.slice\((\d+),\s*(\d+)\)/);
      if (slice) return fakePage.b64.slice(Number(slice[1]), Number(slice[2]));
      if (src.includes("window.__cnVaultMeta || ''")) return JSON.stringify(fakePage.meta);
      if (src.includes("ready: !!window.__cnVaultReady")) {
        return JSON.stringify({ running: false, ready: true, error: "", progress: "Paket hazır" });
      }
      if (src.includes("playing")) return JSON.stringify({ playing: false, y: 120 });
      return undefined;
    },
    loadURL: async () => {},
    loadFile: async () => {},
    send: (channel, payload) => {
      sends.push([channel, payload]);
    },
    capturePage: async () => fakeImage,
    close: () => {},
    focus: () => {
      base.__focusCalls += 1;
    },
    __focusCalls: 0,
    isDestroyed: () => false,
    isCurrentlyAudible: () => Boolean(base.__audible),
    isAudioMuted: () => Boolean(base.__muted),
    setAudioMuted: (muted) => { base.__muted = muted; },
    setBackgroundThrottling: (value) => { base.__backgroundThrottling = value; },
    __focused: true,
    isFocused: () => base.__focused !== false,
    getURL: () => "https://example.com/",
    getTitle: () => "Örnek",
    setWindowOpenHandler: () => {},
    on: (event, handler) => {
      base.__events.set(event, [...(base.__events.get(event) || []), handler]);
      return base;
    },
    once: (event, handler) => base.on(event, handler),
    __events: new Map(),
  };
  return new Proxy(base, {
    get(target, prop) {
      if (prop in target) return target[prop];
      return () => Promise.resolve(undefined);
    },
  });
}

class FakeWebContentsView {
  constructor(options = {}) {
    this.options = options;
    this.webContents = fakeContents(`tab-${views.length}`);
    this.bounds = null;
    this.visible = false;
    // Yalnız gerçek sekmeler sayılır; kabuk arayüzü ayrı bir görünümdür.
    if (String(options.webPreferences?.preload || "").includes("tab-preload")) views.push(this);
  }

  setBounds(bounds) {
    this.bounds = bounds;
  }

  setVisible(value) {
    this.visible = value;
  }

  getVisible() {
    return Boolean(this.visible);
  }

  getBounds() {
    return this.bounds;
  }

  setBorderRadius() {}

  setBackgroundColor() {}

  getMediaSourceId() {
    return "fake-media-source";
  }
}

class FakeBrowserWindow {
  constructor(options = {}) {
    this.options = options;
    this.id = Math.floor(Math.random() * 1e6);
    this.webContents = fakeContents("main");
    this.contentView = {
      children: [],
      addChildView: (child, index) => {
        const at = Number.isInteger(index) ? index : this.contentView.children.length;
        const existing = this.contentView.children.indexOf(child);
        if (existing >= 0) this.contentView.children.splice(existing, 1);
        this.contentView.children.splice(at, 0, child);
      },
      removeChildView: (child) => {
        const at = this.contentView.children.indexOf(child);
        if (at >= 0) this.contentView.children.splice(at, 1);
      },
    };
    this.__events = new Map();
    this.shown = false;
    this.fullscreen = false;
    windows.push(this);
  }

  static getFocusedWindow() {
    return windows[0] || null;
  }

  on(event, handler) {
    this.__events.set(event, [...(this.__events.get(event) || []), handler]);
    return this;
  }

  once(event, handler) {
    return this.on(event, handler);
  }

  show() {
    this.shown = true;
  }

  loadURL() {}

  loadFile() {}

  isDestroyed() {
    return false;
  }

  getContentBounds() {
    return { x: 0, y: 0, width: 1360, height: 900 };
  }

  getBounds() {
    return { x: 0, y: 0, width: 1360, height: 900 };
  }

  setTitle() {}

  focus() {}

  setFullScreen(value) {
    this.fullscreen = Boolean(value);
  }

  isFullScreen() {
    return this.fullscreen;
  }

  isFocused() {
    return true;
  }
}

const fakeSession = {
  setSpellCheckerEnabled() {},
  setPermissionRequestHandler() {},
  setPermissionCheckHandler() {},
  webRequest: { onBeforeRequest() {}, onHeadersReceived() {} },
  protocol: { handle: (scheme, handler) => protocolHandlers.set(scheme, handler) },
  cookies: { get() {}, set() {} },
  clearStorageData: async () => {},
  clearCache: async () => {},
  clearStorageDataSync() {},
  getUserAgent: () => "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
};

const fakeElectron = {
  webContents: {
    fromId: () => fakeContents("from-id"),
    getAllWebContents: () => [],
  },
  app: {
    setName() {},
    getName: () => "Cracknostu",
    getVersion: () => "1.0.0",
    getAppPath: () => root,
    getPath: (name) => (name === "userData" ? path.join(sandbox, "userData") : sandbox),
    get isPackaged() {
      return false;
    },
    commandLine: {
      appendSwitch: (key, value) => switches.push(value === undefined ? [key] : [key, value]),
    },
    whenReady: () => Promise.resolve(),
    on() {},
    once() {},
    quit() {},
    exit() {},
    requestSingleInstanceLock: () => true,
    disableHardwareAcceleration() {},
    setAsDefaultProtocolClient() {},
    setAppUserModelId() {},
  },
  BrowserWindow: FakeBrowserWindow,
  BaseWindow: FakeBrowserWindow,
  WebContentsView: FakeWebContentsView,
  ipcMain: {
    handle(channel, handler) {
      handlers.set(channel, handler);
    },
    on(channel, handler) {
      listeners.set(channel, handler);
    },
    onSync(channel, handler) {
      listeners.set(channel, handler);
    },
  },
  protocol: {
    registerSchemesAsPrivileged() {},
    handle: (scheme, handler) => protocolHandlers.set(scheme, handler),
  },
  session: {
    fromPartition: () => fakeSession,
    defaultSession: fakeSession,
  },
  safeStorage: {
    isEncryptionAvailable: () => false,
    encryptString: (value) => Buffer.from(`plain:${value}`, "utf8"),
    decryptString: (buffer) => buffer.toString("utf8").replace(/^plain:/, ""),
    getSelectedStorageBackend: () => "basic_text",
  },
  shell: {
    openExternal: async () => {},
    showItemInFolder: () => {},
  },
  dialog: {
    showMessageBox: async () => ({ response: 0 }),
    showOpenDialog: async () => ({ canceled: true, filePaths: [] }),
    showSaveDialog: async () => ({ canceled: true, filePath: null }),
  },
  net: {
    fetch: async (request) => {
      throw new Error(`ağ yok: ${String(request?.url || request)}`);
    },
  },
  globalShortcut: { register() {}, unregisterAll() {} },
  nativeTheme: { shouldUseDarkColors: false, on() {} },
  Menu: { setApplicationMenu() {}, buildFromTemplate: () => ({}) },
  clipboard: { writeText() {}, readText: () => "" },
  screen: { getPrimaryDisplay: () => ({ workAreaSize: { width: 1360, height: 900 }, scaleFactor: 1 }), getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
};

/* Sanal kullanıcı verisi dizini ve oturum kalıcılığı sahte. */
storage = { cookie: 0 };

const originalLoad = Module._load;
Module._load = function patchedLoad(request, parent, isMain) {
  if (request === "electron") return fakeElectron;
  return originalLoad.call(this, request, parent, isMain);
};

/* `Response` global olarak var (Node 18+); Electron protokol yanıtı bekliyor. */

const mainPath = path.join(root, "electron/main.cjs");
const before = process.listeners("uncaughtException").length;
require(mainPath);
Module._load = originalLoad;

/* Başlatma zincirinin (whenReady → createWindow) çalışmasına izin ver. */
for (let i = 0; i < 20; i += 1) await new Promise((resolve) => setImmediate(resolve));

check("başlatma: ana pencere oluşturuldu", windows.length >= 1);
check("başlatma: RAM bayrakları uygulandı", switches.length >= 5, `${switches.length}`);
check(
  "başlatma: --process-per-site uygulandı",
  switches.some(([key]) => key === "process-per-site"),
);
check("başlatma: IPC kanalı kaydedildi", handlers.has("cn:invoke"));
check("başlatma: pencere `alwaysOnTop` değil", windows[0].options.alwaysOnTop === false);

const invoke = (cmd, args = {}) => {
  const handler = handlers.get("cn:invoke");
  const event = { sender: windows[0].webContents, senderFrame: { url: "file:///dist/index.html" } };
  return handler(event, cmd, args);
};

/* ------------------------------------------------------------------ */
/* 1 · Protokoller ve çevrimdışı kasa                                  */
/* ------------------------------------------------------------------ */

check("protokol: vault:// kaydedildi", protocolHandlers.has("vault"));
check("protokol: asset:// kaydedildi", protocolHandlers.has("asset"));

/* Önce bir sekme açılmalı: kasa yalnızca açık sayfayı kaydeder. */
const sync = await invoke("tab_sync", {
  request: {
    panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: -20, width: 1360, height: 900 }],
    visible: true,
    focus: "a",
    topInset: 96,
  },
});

check("sekme: WebContentsView oluşturuldu", views.length === 1);
check("sekme: görünür yapıldı", views[0].visible === true);
check("sekme: sayfa adres çubuğunun altından başlar (boşluk yok)", views[0].bounds?.y === 96, JSON.stringify(views[0].bounds));
check(
  "sekme: panel pencereyi boşluksuz doldurur (alt kenara kadar)",
  views[0].bounds?.width === 1360 && views[0].bounds?.height === 804,
  JSON.stringify(views[0].bounds),
);
check(
  "sekme: araç çubuğu yüksekliği kadar kırpıldı, boşluk kalmadı",
  views[0].bounds.y + views[0].bounds.height === 900,
  JSON.stringify(views[0].bounds),
);
check("sekme: panel sol kenardan başlar", views[0].bounds?.x === 0, JSON.stringify(views[0].bounds));

/* Menü açılışı: sayfalar **gizlenmez**, canlı kalır. */
await invoke("plugin:event|listen", { event: "tab-snapshot", handler: 1, target: null });
await new Promise((resolve) => setTimeout(resolve, 20));
sends.length = 0;
await invoke("tab_sync", {
  request: {
    panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
    visible: true,
    overlay: true,
    suspendMedia: false,
    active: "a",
    topInset: 96,
  },
});
check("menü: sayfa canlı kalır (gizlenmez)", views[0].visible === true);
check(
  "menü: donmuş kare yayını yok",
  !sends.some(([channel, message]) => channel === "cn:event" && message?.event === "tab-snapshot"),
  sends.map(([channel, message]) => `${channel}:${message?.event || ""}`).join(","),
);
check(
  "menü: saydam arayüz görünümü en üste taşınır",
  windows[0].contentView.children.length >= 2 &&
    windows[0].contentView.children[windows[0].contentView.children.length - 1] !== views[0],
);

sends.length = 0;
await invoke("tab_sync", {
  request: {
    panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
    visible: true,
    overlay: false,
    suspendMedia: false,
    active: "a",
    topInset: 96,
  },
});
check("menü: kapanınca sayfa görünür kalır", views[0].visible === true);

/* Kabuk ekranı (ana menü/ayarlar/kasa): gerçek medya molası istenir. */
sends.length = 0;
await invoke("tab_sync", {
  request: {
    panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
    visible: false,
    suspendMedia: true,
    active: "a",
    topInset: 96,
  },
});
check("kabuk ekranı: sayfa gizlenir", views[0].visible === false);
check(
  "kabuk ekranı: gerçek pause betiği çalıştırılır",
  String(views[0].webContents.__executed || "").includes("__cnMediaPause"),
  String(views[0].webContents.__executed || "").slice(0, 60),
);

// Opening an internal/new tab hides the view but does not pause or mute it.
await invoke("tab_sync", { request: { panes: [], visible: false, suspendMedia: false, active: "a", topInset: 96 } });
await new Promise((resolve) => setTimeout(resolve, 0));
check("arka plan: kabuk görünürken ses susturulmaz", views[0].webContents.__muted === false);
check("arka plan: sekme ve kabuk throttling kapalı", views[0].options.webPreferences.backgroundThrottling === false && views[0].webContents.__backgroundThrottling === false && windows[0].contentView.children.some((child) => child.webContents === windows[0].webContents && child.options.webPreferences.backgroundThrottling === false));
views[0].webContents.__audible = true;
check("arka plan: ses üreten sekme uyutulmaz", await invoke("tab_hibernate", { label: "a" }) === false);
views[0].webContents.__audible = false;
const oldFrame = views[0].webContents.mainFrame;
views[0].webContents.mainFrame = { framesInSubtree: [
  { executeJavaScript: async () => JSON.stringify({ playing: false, y: 0 }) },
  { executeJavaScript: async () => JSON.stringify({ playing: true, y: 0 }) },
] };
check("arka plan: alt çerçevede oynatma varsa uyutulmaz", await invoke("tab_hibernate", { label: "a" }) === false);
views[0].webContents.mainFrame = oldFrame;
const oldExecute = views[0].webContents.executeJavaScript;
views[0].webContents.executeJavaScript = async () => JSON.stringify({ playing: false, dirty: true, y: 0 });
check("arka plan: değiştirilmiş form korunur", await invoke("tab_hibernate", { label: "a" }) === false);
views[0].webContents.executeJavaScript = async () => { throw new Error("probe failed"); };
check("arka plan: ölçüm başarısızsa sekme korunur", await invoke("tab_hibernate", { label: "a" }) === false);
views[0].webContents.executeJavaScript = oldExecute;

/* Bölünmüş ekran: iki panel yan yana, ikisi de görünür ve taşmaz. */
await invoke("tab_sync", {
  request: {
    panes: [
      { label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 680, height: 804 },
      { label: "b", url: "https://example.org/", x: 680, y: 96, width: 9999, height: 804 },
    ],
    visible: true,
    focus: "b",
    topInset: 96,
  },
});
check("bölünmüş ekran: iki WebContentsView", views.length === 2, `${views.length}`);
check("bölünmüş ekran: sol panel yarım", views[0].bounds?.width === 680 && views[0].bounds?.x === 0);
check(
  "bölünmüş ekran: sağ panel taşmaz (sağa kırpılır)",
  views[1].bounds?.x === 680 && views[1].bounds?.width === 680,
  JSON.stringify(views[1].bounds),
);

/* `cn:tab-bundle` senkron kanalı: sayfa betikleri + eklentiler */
const bundleListener = listeners.get("cn:tab-bundle");
if (bundleListener) {
  const event = { sender: views[0].webContents, returnValue: null, senderFrame: { url: "https://example.com/" } };
  bundleListener(event, { url: "https://example.com/" });
  const bundle = event.returnValue;
  check("enjeksiyon: senkron paket döndü", Boolean(bundle) && typeof bundle === "object", typeof bundle);
  check("enjeksiyon: belge başı betikleri dolu", Array.isArray(bundle?.scripts) && bundle.scripts.length > 0, JSON.stringify(bundle?.scripts?.length));
  check(
    "enjeksiyon: kalkan/turbo/zapper betikleri pakette",
    ["__cnShield", "__cnTurbo", "__cnZapper", "__cnEditor", "__cnFind"].every((name) => JSON.stringify(bundle).includes(name)),
    JSON.stringify(Object.keys(bundle || {})),
  );
} else {
  check("enjeksiyon: senkron kanal kayıtlı", false, "cn:tab-bundle yok");
}

/* Kasa: gerçek yakalama protokolü üzerinden kaydet. */
const saved = await invoke("vault_save", { label: "a" });
check("kasa: vault_save kimlik döndürdü", Boolean(saved?.id), JSON.stringify(saved));
const served = await protocolHandlers.get("vault")({ url: `vault://localhost/${saved.id}/index.html` });
const servedText = await served.text();
check("kasa: protokol 200 döndürdü", served.status === 200);
check("kasa: protokol CSP ekledi", servedText.includes("Content-Security-Policy"));
check("kasa: sayfa gövdesi korundu", servedText.includes("gövde"));
check("kasa: dosyalar diske yazıldı", fs.existsSync(path.join(sandbox, "userData", "vault", saved.id, "index.html")));

const listed = await invoke("vault_list");
check("kasa: listeleme kaydı gösterdi", Array.isArray(listed) && listed.length === 1, JSON.stringify(listed?.length));

/* ------------------------------------------------------------------ */
/* 2 · Şifreleme (IPC üzerinden AES-256-GCM)                           */
/* ------------------------------------------------------------------ */

const sealStatus = await invoke("seal_status");
check("şifreleme: durum geldi", Boolean(sealStatus?.fingerprint), JSON.stringify(sealStatus));

const put = await invoke("seal_put", {
  collection: "history",
  data: JSON.stringify({ url: "https://example.com/", at: "2026-12-07" }),
});
check("şifreleme: kod 64+ karakter", String(put?.code || "").length >= 64, String(put?.code).length);
check("şifreleme: diskte düz metin yok", !fs.readFileSync(path.join(sandbox, "userData", "seal", "secure", "history.json"), "utf8").includes("example.com"));

const sealList = await invoke("seal_list", { collection: "history" });
check("şifreleme: kayıt çözüldü", Array.isArray(sealList) && sealList.length === 1);
check("şifreleme: çözülen veri birebir", JSON.parse(sealList[0].data).url === "https://example.com/");

/* Ana parola olmadan kilit anlamsız (geri açılamaz); önce parola tanımlanır. */
const master = await invoke("seal_master_set", { password: "cok-gizli-parola" });
check("şifreleme: ana parola tanımlandı", master?.master === true, JSON.stringify(master));

await invoke("seal_lock");
let lockedError = "";
try {
  await invoke("seal_list", { collection: "history" });
} catch (error) {
  lockedError = String(error?.message || error);
}
check("şifreleme: kilitliyken okuma reddi", /kilit/i.test(lockedError), lockedError);

let wrongError = "";
try {
  await invoke("seal_master_unlock", { password: "yanlis" });
} catch (error) {
  wrongError = String(error?.message || error);
}
check("şifreleme: yanlış ana parola reddi", /yanlış/i.test(wrongError), wrongError);

const opened = await invoke("seal_master_unlock", { password: "cok-gizli-parola" });
check("şifreleme: doğru parola kilidi açar", opened?.locked === false);
check("şifreleme: kilit açılınca kayıt geri gelir", (await invoke("seal_list", { collection: "history" })).length === 1);

/* ------------------------------------------------------------------ */
/* 4 · RAM modu                                                       */
/* ------------------------------------------------------------------ */

const memoryBefore = await invoke("memory_mode");
check("RAM: durum üç mod sunar", Array.isArray(memoryBefore?.options) && memoryBefore.options.length === 3, JSON.stringify(memoryBefore?.options?.length));

check("RAM: ilk açılışta tasarruf modu", memoryBefore.mode === "tasarruf");
await invoke("memory_set", { mode: "dengeli" });
const changed = await invoke("memory_set", { mode: "tasarruf" });
check("RAM: mod değişti", changed?.mode === "tasarruf", JSON.stringify(changed));
check("RAM: yeniden başlatma bildirildi", changed?.restartRequired === true);
check(
  "RAM: mod diske yazıldı",
  JSON.parse(fs.readFileSync(path.join(sandbox, "userData", "ram.json"), "utf8")).mode === "tasarruf",
);
check("RAM: geçersiz mod 'dengeli'ye düşer", (await invoke("memory_set", { mode: "abc" }))?.mode === "dengeli");

/* ------------------------------------------------------------------ */
/* 5 · Diğer komutlar ayakta mı?                                      */
/* ------------------------------------------------------------------ */

const turboSettings = await invoke("turbo_settings");
check("turbo: ayarlar okundu", typeof turboSettings?.enabled === "boolean");

const extensions = await invoke("extensions_list");
check("eklenti: 7 hazır eklenti", Array.isArray(extensions) && extensions.filter((item) => item.kind === "builtin").length === 7);

const shield = await invoke("shield_status", { label: "a" });
check("kalkan: kural sayısı > 100", Number(shield?.rules) > 100, JSON.stringify(shield?.rules));

const zapperRules = await invoke("zapper_rules", { host: "example.com" });
check("zapper: kural listesi", Array.isArray(zapperRules), JSON.stringify(zapperRules));

const editorSites = await invoke("editor_sites");
check("stüdyo: kayıtlı siteler listesi", Array.isArray(editorSites));

const windowsList = await invoke("window_list");
check("pencere: liste ana pencereyi içerir", Array.isArray(windowsList) && windowsList.length >= 1, JSON.stringify(windowsList));

const cursors = await invoke("co_cursor_push", { label: "a", cursors: [{ id: "p1", name: "Ali", x: 0.5, y: 0.5 }] });
check("imleç: push kabul edildi", cursors !== undefined);

const bgFile = path.join(sandbox, "background.mp4");
fs.writeFileSync(bgFile, "x");
const asset = await invoke("background_asset_allow", { path: bgFile });
check("arka plan: yerel dosya izin listesine eklendi", asset === bgFile, String(asset));
let badAsset = "";
try {
  await invoke("background_asset_allow", { path: path.join(sandbox, "notlar.txt") });
} catch (error) {
  badAsset = String(error?.message || error);
}
check("arka plan: video olmayan dosya reddedilir", /video/i.test(badAsset), badAsset);

/* convertFileSrc → asset://localhost/<encoded> → ana süreç dosyayı servis eder. */
const assetUrl = `asset://localhost/${encodeURIComponent(bgFile)}`;
const assetResponse = await protocolHandlers.get("asset")({ url: assetUrl });
check("arka plan: asset:// izinli dosyayı servis eder", assetResponse.status === 200, String(assetResponse.status));
check(
  "arka plan: doğru içerik türü",
  String(assetResponse.headers.get("content-type")).includes("video/mp4"),
  String(assetResponse.headers.get("content-type")),
);
const denied = await protocolHandlers.get("asset")({ url: `asset://localhost/${encodeURIComponent("/etc/passwd")}` });
check("arka plan: izin listesi dışındaki dosya servis edilmez", denied.status === 404, String(denied.status));

const selfTest = await invoke("seal_self_test");
check("şifreleme: öz sınama IPC üzerinden geçti", selfTest?.ok === true, JSON.stringify(selfTest?.steps));

const boot = await invoke("window_boot");
check("pencere: window_boot etiketi", boot?.label === "main", JSON.stringify(boot));

const turboSaved = await invoke("turbo_save_settings", { settings: { enabled: false, retryMs: 4321 } });
const turboReloaded = await invoke("turbo_settings");
check("turbo: ayarlar IPC üzerinden kalıcı", turboReloaded?.enabled === false && turboReloaded?.retryMs === 4321, JSON.stringify(turboReloaded));

const quit = await invoke("app_quit");
check("uygulama: quit komutu yanıtladı", quit !== undefined);

/* ------------------------------------------------------------------ */
/* 6 · HTML5 tam ekran (video)                                        */
/* ------------------------------------------------------------------ */

{
  const shell = windows[0];
  const sent = [];
  const originalSend = shell.webContents.send;
  shell.webContents.send = (channel, payload) => sent.push({ channel, payload });

  // Arayüz `html-fullscreen-change` dinleyicisini kaydeder (main.cjs emit'i
  // yalnızca kayıtlı dinleyicilere gönderir).
  await invoke("plugin:event|listen", { event: "html-fullscreen-change", handler: 4242, target: null });

  const tabContents = views[0].webContents;
  const fire = (name) => {
    const ornekler = tabContents.__events.get(name) || [];
    for (const handler of ornekler) handler({}, name === "enter-html-full-screen");
    return ornekler.length;
  };

  check("tam ekran: sekme `enter-html-full-screen` dinliyor", (tabContents.__events.get("enter-html-full-screen") || []).length > 0);

  fire("enter-html-full-screen");
  await new Promise((resolve) => setImmediate(resolve));

  check("tam ekran: pencere tam ekrana alındı", shell.fullscreen === true);
  const enter = sent.filter((item) => item.payload?.event === "html-fullscreen-change");
  check("tam ekran: arayüze olay gitti", enter.length === 1, JSON.stringify(enter.length));
  check("tam ekran: olay gövdesi `fullscreen: true`", enter[0]?.payload?.payload?.fullscreen === true);
  check("tam ekran: olay sekme etiketini taşır", enter[0]?.payload?.payload?.label === "a", JSON.stringify(enter[0]?.payload?.payload));

  fire("leave-html-full-screen");
  await new Promise((resolve) => setImmediate(resolve));

  check("tam ekran: pencere tam ekrandan çıktı", shell.fullscreen === false);
  const exit = sent.filter((item) => item.payload?.event === "html-fullscreen-change");
  check("tam ekran: çıkış olayı da yayıldı", exit.length === 2 && exit[1]?.payload?.payload?.fullscreen === false);

  // Aynı olay iki kez gelirse arayüz boşuna güncellenmez.
  fire("leave-html-full-screen");
  await new Promise((resolve) => setImmediate(resolve));
  check("tam ekran: yinelenen olay yayılmıyor", sent.filter((item) => item.payload?.event === "html-fullscreen-change").length === 2);

  shell.webContents.send = originalSend;
}

/* ------------------------------------------------------------------ */
/* 7 · Odak çalma koruması                                            */
/* ------------------------------------------------------------------ */

{
  const shell = windows[0];
  const tabContents = views[0].webContents;
  const before = tabContents.__focusCalls;

  // Pencere aktif değilken sekmeye odak verilmemeli.
  const originalIsFocused = shell.isFocused;
  shell.isFocused = () => false;
  await invoke("tab_sync", {
    request: {
      panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
      visible: true,
      focus: "a",
      topInset: 96,
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  check("odak: pencere pasifken sayfaya odak verilmez", tabContents.__focusCalls === before, `${tabContents.__focusCalls} vs ${before}`);

  // Pencere aktifken odak verilir; zaten odaklıysa gereksiz focus() yok.
  shell.isFocused = () => true;
  tabContents.__focused = false;
  await invoke("tab_sync", {
    request: {
      panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
      visible: true,
      focus: "a",
      topInset: 96,
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  check("odak: pencere aktifken odak verilir", tabContents.__focusCalls > before);
  const afterFocus = tabContents.__focusCalls;
  tabContents.__focused = true;
  await invoke("tab_sync", {
    request: {
      panes: [{ label: "a", url: "https://example.com/makale", x: 0, y: 96, width: 1360, height: 804 }],
      visible: true,
      focus: "a",
      topInset: 96,
    },
  });
  check("odak: zaten odaklı sayfaya yeniden focus() yok", tabContents.__focusCalls === afterFocus);
  shell.isFocused = originalIsFocused;
}

/* ------------------------------------------------------------------ */
/* 8 · Güncelleme komutları: gerçek IPC + sahte GitHub + gerçek disk     */
/* ------------------------------------------------------------------ */

if (["win32", "linux"].includes(process.platform) && process.arch === "x64") {
  const { createHash } = await import("node:crypto");
  const { pathToFileURL } = await import("node:url");
  const content = Buffer.from("verified native update package");
  const sha256 = createHash("sha256").update(content).digest("hex");
  const name = process.platform === "win32" ? "Cracknostu-1.0.0-setup.exe" : "Cracknostu-1.0.0-x86_64.AppImage";
  const assetUrl = `https://github.com/OMGesce11/Cracknostu/releases/download/latest/${name}`;
  const originalFetch = globalThis.fetch;
  const originalReveal = fakeElectron.shell.showItemInFolder;
  const requested = [];
  const revealed = [];
  globalThis.fetch = async (url, options) => {
    assert.equal(options.redirect, "manual");
    requested.push(url);
    if (url === assetUrl) return new Response(content);
    return Response.json({ id: 1, tag_name: "latest", published_at: "2026-12-10T00:00:00Z", draft: false, prerelease: false,
      assets: [{ id: 10, name, size: content.length, state: "uploaded", updated_at: "2026-12-10T00:00:00Z", browser_download_url: assetUrl, digest: `sha256:${sha256}` }] });
  };
  fakeElectron.shell.showItemInFolder = (file) => revealed.push(file);
  const sender = windows[0].webContents;
  const frame = { url: pathToFileURL(path.join(root, "dist", "index.html")).href, parent: null };
  sender.mainFrame = frame;
  const updateInvoke = (cmd, args = {}, event = { sender, senderFrame: frame }) => handlers.get("cn:invoke")(event, cmd, args);
  for (const event of [
    { sender: views[0].webContents, senderFrame: { url: "https://evil.test/" } },
    { sender, senderFrame: { url: "https://evil.test/", parent: frame } },
    { sender },
  ]) await assert.rejects(updateInvoke("update_check", {}, event));
  check("güncelleme: uzak sayfa/alt çerçeve IPC isteği reddedildi", requested.length === 0);
  const localUrl = frame.url;
  frame.url = "https://evil.test/";
  await assert.rejects(updateInvoke("update_check"));
  frame.url = localUrl;
  check("güncelleme: ana çerçeve uzak adrese gezinmişse yetki verilmez", requested.length === 0);
  const checked = await updateInvoke("update_check", { force: true, url: "https://evil.test/" });
  check("güncelleme: sabit GitHub latest API'si ve ana pencere kimliği", requested.length === 1 && requested[0] === "https://api.github.com/repos/OMGesce11/Cracknostu/releases/latest" && checked.primary === true);
  await assert.rejects(updateInvoke("update_download", { assetId: 999 }));
  check("güncelleme: uydurma asset kimliği indirme başlatmaz", requested.length === 1);
  await invoke("plugin:event|listen", { event: "update-progress", handler: 9898, target: null });
  const saved = await updateInvoke("update_download", { assetId: 10, url: "https://evil.test/", path: "/etc/passwd" });
  check("güncelleme: renderer URL/yol argümanını değiştiremez", requested.at(-1) === assetUrl && saved.path.startsWith(path.join(sandbox, "CracknostuUpdates")));
  check("güncelleme: gerçek dosya akışlı yazıldı ve doğrulandı", saved.sha256 === sha256 && fs.readFileSync(saved.path).equals(content));
  check("güncelleme: indirme yükleyiciyi kendiliğinden çalıştırmaz", revealed.length === 0);
  check("güncelleme: native ilerleme olayı IPC'den ulaştı", sends.some(([channel, message]) => channel === "cn:event" && message?.event === "update-progress" && message.payload?.phase === "verifying"));
  const opened = await updateInvoke("update_open", { path: "/etc/passwd" });
  check("güncelleme: yalnız bellekte tutulan doğrulanmış dosya gösterilir", opened === "revealed" && revealed[0] === saved.path);
  globalThis.fetch = originalFetch;
  fakeElectron.shell.showItemInFolder = originalReveal;
}

/* ------------------------------------------------------------------ */
/* Rapor                                                              */
/* ------------------------------------------------------------------ */

fs.rmSync(sandbox, { recursive: true, force: true });
check("hata: yakalanmamış istisna yok", process.listeners("uncaughtException").length === before);

let failed = 0;
for (const [ok, name, extra] of results) {
  if (!ok) failed += 1;
  console.log(`${ok ? "✓" : "✗"} ${name}${extra && !ok ? ` — ${extra}` : ""}`);
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed > 0) {
  console.error(`${failed} kontrol başarısız`);
  process.exit(1);
}
