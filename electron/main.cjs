"use strict";

/**
 * Cracknostu — Electron ana süreci (gerçek Chromium motoru).
 *
 * ## Mimari
 *
 * ```
 *  ┌──────────────────────────── BrowserWindow (main) ───────────────────────────┐
 *  │  webContents: arayüz (React) — preload.cjs üzerinden `invoke(...)` köprüsü   │
 *  │  contentView                                                                 │
 *  │    ├── WebContentsView  "t1"  → sayfa (gerçek Chromium)                      │
 *  │    ├── WebContentsView  "t2"  → bölünmüş ekranın ikinci paneli               │
 *  │    └── …                                                                     │
 *  └─────────────────────────────────────────────────────────────────────────────┘
 * ```
 *
 * Arayüz hiç değişmez: `preload.cjs` Tauri'nin `__TAURI_INTERNALS__` sözleşmesini
 * birebir uygular (`invoke`, `transformCallback`, `plugin:event|listen`), bu
 * yüzden `src/` içindeki tüm `invoke(...)` çağrıları **aynı adlarla** çalışır.
 * Komutlar burada (`COMMANDS`) karşılanır; ağır mantık `electron/lib/*.cjs`
 * modüllerindedir ve düz Node testleriyle doğrulanır.
 *
 * ## RAM
 *
 * `ram.cjs` moduna göre Chromium bayrakları süreç başlamadan uygulanır
 * (`--process-per-site`, `--enable-gpu-rasterization`, telemetri kapalı, JS
 * yığın sınırı). Uyku eşiği Ayarlar → Performans'taki RAM Modu ile belirlenir.
 */

const fs = require("node:fs");
const path = require("node:path");
const { Readable, Transform } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { pathToFileURL } = require("node:url");

const {
  app,
  BrowserWindow,
  BaseWindow,
  WebContentsView,
  Menu,
  clipboard,
  dialog,
  ipcMain,
  net,
  protocol,
  safeStorage,
  session,
  shell,
  screen,
  webContents,
} = require("electron");

const util = require("./lib/util.cjs");
const { actionBadge, popupBounds } = require("./lib/chrome-action-adapter.cjs");
const ram = require("./lib/ram.cjs");
const { createScripts } = require("./lib/scripts.cjs");
const { createSeal } = require("./lib/seal.cjs");
const {
  createVault,
  hydrateAssets,
  appendRemoteSheets,
  isVaultUrl,
  guessMime,
  VAULT_CSP,
} = require("./lib/vault.cjs");
const { createTurbo, probe, failureCode } = require("./lib/turbo.cjs");
const { createExtensions, parseSearch } = require("./lib/extensions.cjs");
const {
  createZapper,
  createEditor,
  allRules,
  setDynamicRules,
  isMalwareHost,
  ruleCount,
  sanitizeCursors,
  sanitizeAction,
} = require("./lib/sites.cjs");
const { fileResponse, importBackground } = require("./lib/media-files.cjs");
const { createNetworkShield } = require("./lib/shield.cjs");
const { createRecentDownloads } = require("./lib/recent-downloads.cjs");
const { createMediaControls } = require("./lib/media-controls.cjs");
const { createConverter } = require("./lib/converter.cjs");
const { cursorRoleRules } = require("./lib/cursor-roles.cjs");
const { createCursorAnimator, extractGlobalCursor } = require("./lib/cursor-animator.cjs");
const { unpackCursorZip } = require("./lib/cursor-archive.cjs");
const { createAdblock } = require("./lib/adblock.cjs");
const { createFilterUpdates } = require("./lib/filter-updates.cjs");
const { createDnrEngine } = require("./lib/dnr.cjs");
const { buildArchive } = require("./lib/vault-archive.cjs");
const { createChromeBridge, ensureExtensionPreloads } = require("./lib/chrome-bridge.cjs");
const { randomUUID } = require("node:crypto");
const { createTabManager } = require("./lib/tabs.cjs");
const tabMetrics = require("./lib/tabmetrics.cjs");
const {
  createTor,
  DOWNLOAD_TR,
  DOWNLOAD_URL,
  proxyFor,
  blockedProxy,
  hardenWebRTC,
  detectPort,
} = require("./lib/tor.cjs");
const { createYtdlp } = require("./lib/ytdlp.cjs");
const shortcuts = require("./lib/shortcuts.cjs");
const { installContextMenu, buildClickableTemplate } = require("./lib/context-menu.cjs");
const { buildTabMenu } = require("./lib/tab-menu.cjs");
let webContextMenu = null;
const { createP2PDownloads, trustedP2PUi } = require("./lib/p2p-downloads.cjs");
const { createUpdater, trustedUiUrl } = require("./lib/updates.cjs");
const {
  createCrxStore,
  extensionIdFromUrl,
  isValidExtensionId,
  crxUrlFor,
  readManifest,
} = require("./lib/crx.cjs");
const extensionPlatform = require("./lib/chrome-platform.cjs");

/* ------------------------------------------------------------------ */
/* Yollar                                                              */
/* ------------------------------------------------------------------ */

const ROOT = path.join(__dirname, "..");
const DEV_URL = process.env.CRACKNOSTU_DEV_URL || "";
const IS_DEV = Boolean(DEV_URL);

/** Paketlenmiş uygulamada betikler `resources/app-scripts` altındadır. */
function scriptsDir() {
  const packaged = path.join(process.resourcesPath || "", "app-scripts");
  if (app.isPackaged && fs.existsSync(packaged)) return packaged;
  return path.join(ROOT, "src-tauri", "scripts");
}

const APP_NAME = "Cracknostu";
const MAIN_LABEL = "main";

// Uygulama adı **yollardan önce** sabitlenir: `userData` klasörü buna bağlıdır.
app.setName(APP_NAME);

const dataDir = () => app.getPath("userData");
const p2pDownloads = createP2PDownloads({ downloadDir: () => app.getPath("downloads") });

/* ------------------------------------------------------------------ */
/* Başlatma bayrakları (RAM modu)                                       */
/* ------------------------------------------------------------------ */

const ramStorePath = path.join(dataDir(), "ram.json");
const ramMode = ram.normalizeMode(util.readJson(ramStorePath, {}).mode ?? "tasarruf");

for (const [key, value] of ram.flagsFor(ramMode)) {
  if (value === null) app.commandLine.appendSwitch(key);
  else app.commandLine.appendSwitch(key, value);
}

// Linux: GPU birleştirme ve donanımsal video kod çözme açık kalsın.
if (process.platform === "linux") {
  app.commandLine.appendSwitch("enable-features", "VaapiVideoDecoder,VaapiVideoEncoder,CanvasOopRasterization");
  app.commandLine.appendSwitch("ignore-gpu-blocklist");
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: "vault",
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
  },
  {
    scheme: "asset",
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true },
  },
]);

/* ------------------------------------------------------------------ */
/* Durum                                                               */
/* ------------------------------------------------------------------ */

/** label → { label, win, tabs, bootUrl, urls, private } */
const windows = new Map();
/** Tor motoru — tüm pencerelerin oturumlarına SOCKS5 uygular. */
const tor = createTor({
  sessions: () => [
    session.defaultSession,
    ...[...windows.values()].filter((entry) => !entry.win.isDestroyed()).map((entry) => entry.session),
  ],
  // Tor oturumları ayrıca izlenir: Tor kapanınca bu oturumlar doğrudan
  // bağlantıya **düşmez**, erişilemeyen SOCKS5 adresine kilitlenir.
  torSessions: () =>
    [...windows.values()]
      .filter((entry) => entry.torWindow && !entry.win.isDestroyed())
      .map((entry) => entry.session),
  onChange: (snapshot) => {
    if (snapshot.active) void chromeBridge?.proxy?.forget();
    emit("tor-status", snapshot);
    for (const entry of windows.values()) {
      if (!entry.torWindow || entry.win.isDestroyed()) continue;
      // Kopan Tor'u arayüze hemen bildir; sekme ağları kill-switch'te kalır.
      entry.torStatus = snapshot.active
        ? {
            status: "active",
            active: true,
            port: snapshot.port,
            message: `✓ Tor Ağına Bağlandı · SOCKS5 127.0.0.1:${snapshot.port}`,
            downloadUrl: DOWNLOAD_URL,
          }
        : {
            status: "missing",
            active: false,
            port: null,
            message: "Tor bağlantısı bulunamadı — IP sızıntısını önlemek için trafik durduruldu",
            downloadUrl: DOWNLOAD_URL,
          };
      emit("window-tor-status", entry.torStatus, entry.label);
    }
  },
  log: (message) => console.warn("[tor]", message),
});
/** yt-dlp motoru (İndirilenler). İlk kullanımda hazırlanır. */
let ytdlp = null;
function ytdlpEngine() {
  if (!ytdlp) {
    ytdlp = createYtdlp({
      userData: app.getPath("userData"),
      downloadsDir: app.getPath("downloads"),
      log: (message) => console.warn("[yt-dlp]", message),
    });
  }
  return ytdlp;
}

/** HTML5 tam ekranda olan pencereler (çıkışta arayüz çubukları geri gelir). */
const htmlFullscreenWindows = new Set();
/** Etkin eklenti uygulamaları için son URL (uygulama anında). */
const listeners = new Map();
/** `convertFileSrc` ile erişime açılan dosyalar (kullanıcı seçimi). */
const allowedAssets = new Set();
let windowCounter = 0;
let quitting = false;
let chromeBridge = null;
/** Son indirilen imleç: arayüz tek tıkla uygular (yalnız açık oturum). */
let lastCursorDownload = null;
/** Sayfaya `insertCSS` ile eklenen imleç anahtarları (WebContents.id → key). */
const pageCursorKeys = new Map();
const shieldPausePath = path.join(dataDir(), "shield-paused.json");
/** Statik `declarativeNetRequest` kuralları; uzantı yüklenince doldurulur. */
const dnrEngine = createDnrEngine({
  onError: (id, message) => console.warn(`[dnr] ${id}: ${message}`),
});
let extensionRuleMatcher = null;
extensionRuleMatcher = (details) => dnrEngine.evaluate(details);
const networkShield = createNetworkShield({
  loadPaused: () => util.readJson(shieldPausePath, {}),
  savePaused: (value) => util.writeJson(shieldPausePath, value),
  extensionRules: (details) => extensionRuleMatcher?.(details) ?? null,
  onChange: queueShieldUpdate,
});

// Created only for the persistent shared tab session, never private/Tor sessions.
let sharedAdblock = null;

/** Canlı filtre listeleri: önbellek açılışta yüklenir, ağ arka planda günceller. */
const filterUpdates = createFilterUpdates({ dir: dataDir() });
try {
  setDynamicRules(filterUpdates.loadCached());
} catch {
  /* bozuk önbellek: yerleşik kurallar kullanılır */
}

const scripts = createScripts({
  dir: scriptsDir(),
  pagesDir: path.join(__dirname, "pages"),
  filterRules: allRules,
});

/** Chrome Web Store alan adları (uzantı kurulum düğmesi burada enjekte edilir). */
const STORE_HOSTS = new Set(["chromewebstore.google.com", "chrome.google.com"]);
function isStoreUrl(url) {
  try {
    const parsed = new URL(String(url));
    return STORE_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

/** İmleç galerisi alan adları (içerik betiği ve indirme doğrulaması). */
const CURSOR_SITE_HOSTS = ["sweezy-cursors.com", "cursors-4u.com"];
function isCursorSiteHost(hostname) {
  const host = String(hostname || "").toLowerCase();
  return CURSOR_SITE_HOSTS.some((base) => host === base || host.endsWith(`.${base}`));
}
const seal = createSeal({
  dir: path.join(dataDir(), "seal"),
  secureStore: {
    read: () => {
      const file = path.join(dataDir(), "seal", "keyring.bin");
      try {
        const raw = fs.readFileSync(file);
        if (!raw.length) return null;
        if (!safeStorage.isEncryptionAvailable()) return raw.toString("utf8");
        return safeStorage.decryptString(raw);
      } catch {
        return null;
      }
    },
    write: (text) => {
      if (!safeStorage.isEncryptionAvailable()) return false;
      const file = path.join(dataDir(), "seal", "keyring.bin");
      util.ensureDir(path.dirname(file));
      fs.writeFileSync(file, safeStorage.encryptString(text), { mode: 0o600 });
      return true;
    },
    source: () => "keyring",
  },
});
const vault = createVault({ dir: path.join(dataDir(), "vault") });
const turbo = createTurbo({ dir: dataDir() });
const extensions = createExtensions({ dir: path.join(dataDir(), "extensions"), scripts });
const zapper = createZapper({ dir: dataDir() });
const editor = createEditor({ dir: dataDir() });
const updater = createUpdater({
  // Chromium net.fetch cancels manual redirects on some Electron versions.
  // Node fetch exposes redirect responses so the updater can validate each hop.
  fetch: (url, options) => globalThis.fetch(url, options),
  directory: path.join(app.getPath("downloads"), "CracknostuUpdates"),
  reveal: (file) => shell.showItemInFolder(file),
});

const tabBundleFor = (url, { ghosteryManaged = false } = {}) => {
  const vaultUrl = (() => {
    const id = vault.idForUrl(url);
    return id ? vault.pageUrl(id) : null;
  })();

  if (isVaultUrl(url) || /^chrome-extension:/.test(url)) return { scripts: [], extensions: [] };
  const youtube = /^(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)\//i.test(String(url || ""));
  const bundle = scripts.pageBundle(turbo.pageConfig(url, { vaultUrl }), { youtube, ghosteryManaged, shieldEnabled: networkShield.isEnabled(), sitePaused: networkShield.isPaused(url) });
  bundle.unshift(scripts.readPage("media_session.js"));
  if (isStoreUrl(url)) bundle.push(scripts.readPage("store_install.js"));
  // İmleç galerileri: kartların yanına "⚡ Cracknostu İmleci Yap" eklenir.
  try {
    if (isCursorSiteHost(new URL(String(url || "")).hostname)) {
      bundle.push(scripts.readPage("cursor_apply.js"));
    }
  } catch {
    /* geçersiz URL: yalnız genel paket */
  }

  return {
    scripts: bundle,
    extensions: extensions.scriptsFor(url).map((item) =>
      item.code ? scripts.wrapExtension(item.id, item.code) : "",
    ),
  };
};

/* ------------------------------------------------------------------ */
/* Chrome uzantıları (.crx)                                            */
/* ------------------------------------------------------------------ */

/** `userData/extensions` — CRX kurulum kökü. */
const crxStore = createCrxStore({
  dir: path.join(dataDir(), "extensions"),
  fetchBuffer: async (url) => {
    const response = await net.fetch(url, { bypassCustomProtocolHandlers: true });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  },
});

/**
 * **Sekmelerin ve uzantıların ortak oturumu.**
 *
 * Uzantı `defaultSession`'a yüklenirse sayfalar `persist:cracknostu`
 * bölümünde açıldığı için content script'ler **hiç çalışmaz** ve
 * `chrome-extension://<ID>/popup.html` sayfası bulunamaz. Bu yüzden uzantılar
 * sekmelerle **aynı** oturuma yüklenir (`TAB_PARTITION`).
 */
const TAB_PARTITION = "persist:cracknostu";

/** Sekmelerle aynı oturum (uzantılar, popup'lar, izinler burada yaşar). */
let sharedSessionRef = null;
function sharedTabSession() {
  // `session.fromPartition` aynı bölüm için aynı nesneyi döndürür; yine de
  // tek referans tutmak `ElectronChromeExtensions`/`WebContents` oturum
  // eşitliğini garanti eder (yanlış oturuma uzantı yüklenmesi imkânsız).
  const destroyed =
    sharedSessionRef && typeof sharedSessionRef.isDestroyed === "function" && sharedSessionRef.isDestroyed();
  if (!sharedSessionRef || destroyed) {
    sharedSessionRef = session.fromPartition(TAB_PARTITION);
  }
  return sharedSessionRef;
}

function parseTabUrl(raw) {
  const text = String(raw || "").trim();
  if (text === "about:blank") return new URL(text);
  if (/^chrome-extension:/.test(text) && chromeBridge?.extensionFor(text)) return new URL(text);
  return util.parseUrlInput(text);
}

function entryForContents(contents) {
  return ownerOf(contents) || [...windows.values()].find((entry) => entry.tabs?.labelOf(contents)) || null;
}

function publishNativeTab(entry, label, active) {
  const payload = { label, kind: "created", url: entry.tabs.currentUrl(label), title: "", active };
  const ready = [...listeners.values()].some((listener) => listener.event === "tab-event" && listener.webContents === entry.win.webContents);
  if (ready) emit("tab-event", payload, entry.label);
  else entry.pendingTabs.set(label, payload);
}

function createNativeTab(entry, raw, active = true) {
  const label = `native-${randomUUID()}`;
  const url = parseTabUrl(raw || "about:blank").toString();
  const contents = entry.tabs.createBackground(label, url);
  publishNativeTab(entry, label, active);
  return [contents, entry.win];
}

function openInTab(contents, details) {
  const raw = String(details.url || "");
  let entry = entryForContents(contents) || [...windows.values()].find((item) => !item.private && !item.win.isDestroyed());
  const extension = chromeBridge?.extensionFor(contents.getURL());
  const gesture = details.disposition !== "other" || Boolean(extension);
  if (!entry || (!/^https?:\/\//i.test(raw) && !(extension && /^chrome-extension:/.test(raw)))) return { action: "deny" };
  // Uzantı sayfaları (popup/yan panel/`chrome.tabs.create`) yalnız ortak
  // oturumda yüklenebilir: özel pencereden açılsa bile normal pencereye taşınır.
  if (entry.private && extension && /^chrome-extension:/i.test(raw)) {
    entry = [...windows.values()].find((item) => !item.private && !item.win.isDestroyed()) || entry;
  }
  if (networkShield.blockPopup(contents, raw, gesture)) return { action: "deny" };
  createNativeTab(entry, raw, details.disposition !== "background-tab");
  return { action: "deny" };
}

/** Yüklü Chromium uzantılarını bu oturumda izler (id → uzantı adı). */
const loadedExtensions = new Map();

/**
 * Uzantı sağlığı: servis çalışanı / uzantı sayfası konsol hataları.
 *
 * `cracknostu://extensions` kartında "🔄 Yeniden Yükle" ve hata metni bu
 * kayıttan beslenir. Hatalar diske yazılmaz; oturumla birlikte temizlenir.
 */
const extensionHealth = new Map();

function extensionIdFromContentUrl(raw) {
  try {
    const url = new URL(String(raw || ""));
    if (url.protocol !== "chrome-extension:") return null;
    return isValidExtensionId(url.hostname) ? url.hostname : null;
  } catch {
    return null;
  }
}

/**
 * Yalnız gerçek çalışma zamanı hataları panelde gösterilir. Chromium'un
 * `ScriptProcessorNode is deprecated` gibi bilgilendirici konsol uyarıları
 * kırmızı hata kutusuna dönüşmemelidir.
 */
function isExtensionRuntimeError(level, message) {
  const text = String(message || "");
  if (!text.trim() || /deprecated|is deprecated/i.test(text)) return false;
  const numeric = Number(level);
  const errorLevel = numeric >= 3 || String(level).toLowerCase() === "error";
  if (errorLevel) return true;
  // Bazı Electron sürümlerinde uncaught hatalar `error` seviyesi yerine
  // konsol metni olarak gelir; bunları kaçırmayalım.
  return /uncaught|unhandledrejection|unhandled promise/i.test(text);
}

function noteExtensionError(id, message) {
  if (!isValidExtensionId(id)) return;
  const text = String(message || "").trim().slice(0, 600);
  if (!text || /deprecated/i.test(text)) return;
  const previous = extensionHealth.get(id);
  if (previous === text) return;
  extensionHealth.set(id, text);
  emit("crx-changed", { id, error: text });
}

function watchExtensionHealth(contents) {
  if (!contents || contents.__cnHealthWatched) return;
  contents.__cnHealthWatched = true;
  contents.on("console-message", (_event, level, message, line, sourceId) => {
    if (!isExtensionRuntimeError(level, message)) return;
    const id =
      extensionIdFromContentUrl(contents.getURL?.() || "") ||
      extensionIdFromContentUrl(sourceId || "");
    if (id) {
      noteExtensionError(
        id,
        `${message}${line ? ` (satır ${line})` : ""}${sourceId ? ` · ${sourceId}` : ""}`,
      );
    }
  });
  contents.on("render-process-gone", (_event, details) => {
    const id = extensionIdFromContentUrl(contents.getURL?.() || "");
    if (id) noteExtensionError(id, `Uzantı süreci çöktü: ${details?.reason || "bilinmeyen"}`);
  });
  contents.on("preload-error", (_event, preloadPath, error) => {
    const id = extensionIdFromContentUrl(contents.getURL?.() || "");
    if (id) noteExtensionError(id, `Ön yükleme hatası (${preloadPath}): ${error?.message || error}`);
  });
}

/**
 * Uzantıyı oturuma yükler.
 *
 * Electron 33 `session.loadExtension()`, yeni sürümler
 * `session.extensions.loadExtension()` sunar; ikisi de desteklenir.
 */
async function loadChromeExtension(id, dirPath, targetSession = sharedTabSession()) {
  // Uzantı **her zaman** sekmelerin ortak oturumuna yüklenir. Çağıran taraf
  // yanlışlıkla başka bir oturum (ör. özel pencere `temp:`) geçirse bile
  // içerik betikleri ve `chrome-extension://` sayfaları çalışmaya devam eder.
  const shared = sharedTabSession();
  if (targetSession !== shared) {
    console.warn("Uzantı oturumu sekmelerden farklıydı; persist:cracknostu'ya sabitlendi");
    targetSession = shared;
  }
  const manager =
    targetSession.extensions && typeof targetSession.extensions.loadExtension === "function"
      ? targetSession.extensions
      : { loadExtension: (p, o) => targetSession.loadExtension(p, o) };

  try {
    const extension = await manager.loadExtension(dirPath, { allowFileAccess: true });
    if (!isValidExtensionId(extension?.id)) throw new Error("Uzantının gerçek kimliği alınamadı");
    loadedExtensions.set(id, dirPath);
    crxStore.markLoaded(id, true, extension.id);
    // Statik reklam/izleyici kuralları ağ katmanına bağlanır.
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(dirPath, "manifest.json"), "utf8"));
      const count = dnrEngine.addExtension(extension.id, dirPath, manifest);
      if (count) console.log(`[dnr] ${id}: ${count} statik kural etkin`);
    } catch (error) {
      console.warn(`[dnr] ${id}: manifest okunamadı (${error.message})`);
    }
    return true;
  } catch (error) {
    crxStore.markLoaded(id, false);
    noteExtensionError(id, `Uzantı yüklenemedi: ${error && error.message ? error.message : error}`);
    throw new Error(`Uzantı yüklenemedi: ${error && error.message ? error.message : error}`);
  }
}

/** Uzantıyı oturumdan düşürür (dosyalar silinmeden). */
function unloadChromeExtension(id, targetSession = sharedTabSession()) {
  targetSession = sharedTabSession();
  const manager =
    targetSession.extensions && typeof targetSession.extensions.removeExtension === "function"
      ? targetSession.extensions
      : { removeExtension: (value) => targetSession.removeExtension(value) };
  const runtimeId = crxStore.record(id)?.runtimeId || id;
  try {
    manager.removeExtension(runtimeId);
  } catch {
    /* yüklü değildi */
  }
  loadedExtensions.delete(id);
  void chromeBridge?.proxy?.remove(runtimeId).catch((error) => console.warn("Uzantı proxy temizlenemedi:", error?.message || error));
  dnrEngine.removeExtension(runtimeId);
  // Uzantı düşürülünce açık yüzeyleri (popup + yan panel + offscreen) kapanır.
  closeSidePanel(id);
  closeOffscreenDocument(runtimeId);
  for (const key of [...identityTokenCache.keys()]) {
    if (key.startsWith(`${runtimeId}:`)) identityTokenCache.delete(key);
  }
  const popup = extensionPopups.get(id);
  if (popup && !popup.isDestroyed()) popup.close();
  crxStore.markLoaded(id, false);
}

/** Simge MIME türü (dosya uzantısına göre). */
function iconMime(file) {
  const ext = path.extname(String(file || "")).toLowerCase();
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  return "image/png";
}

/**
 * Arayüz için uzantı listesi: kayıt defterine **simgeyi data URL olarak** ekler.
 *
 * Simge, uzantının kendi klasöründen okunur (`icons[128]` → en büyük). Böylece
 * araç çubuğundaki raptiye ve panel satırı Chrome'daki gibi gerçek ikonu
 * gösterir; arayüz `file://` okumaz, yalnız hazır data URL alır.
 */
function crxListUi() {
  return crxStore.list().map((item) => {
    let icon = null;
    if (item.iconPath) {
      try {
        const file = path.join(item.path, item.iconPath);
        const stat = fs.statSync(file);
        if (stat.isFile() && stat.size <= 256 * 1024) {
          icon = `data:${iconMime(item.iconPath)};base64,${fs.readFileSync(file).toString("base64")}`;
        }
      } catch {
        /* simge yoksa harf gösterilir */
      }
    }
    const health = extensionHealth.get(item.id) || extensionHealth.get(item.runtimeId) || null;
    const tabId = activeWindowEntry()?.tabs?.activeWebContents()?.id;
    const badge = actionBadge(chromeBridge?.bridge, item.runtimeId, tabId);
    // Eski oturumdan kalan "deprecated" uyarısını da temizle.
    return { ...item, icon, badgeText: badge.text, badgeColor: badge.color, error: health && !/deprecated/i.test(health) ? health : null };
  });
}

/** Açık uzantı popup'ları: uzantı kimliği → pencere. */
const extensionPopups = new Map();

/** Açık uzantı popup'larını kapatır (pencere taşındığında/boyut değiştiğinde). */
function closeExtensionPopups() {
  for (const popup of extensionPopups.values()) {
    if (popup && !popup.isDestroyed()) popup.close();
  }
  extensionPopups.clear();
}

/**
 * Uzantının kendi açılır penceresini **tıpkı Chrome gibi** ikonun altında açar.
 *
 * - İkon dikdörtgeni arayüzden **CSS pikseli** olarak gelir
 *   (`chrome://extensions` tarzı popup konumu). Pencere, içerik alanının
 *   ekran koordinatlarına çevrilip sağ kenarı ikonun sağına hizalanır; böylece
 *   adres çubuğunun altında, taşma yapmadan açılır.
 * - `frame: false`, `resizable: false`, `skipTaskbar: true`; odak kaybında
 *   (`blur`) Chrome'daki gibi **otomatik kapanır**.
 * - Aynı uzantının popup'ı açıkken ikona yeniden tıklanırsa kapanır.
 * - Sayfa, uzantının yüklendiği **sekme oturumunda** (`persist:cracknostu`)
 *   açıldığı için `chrome-extension://` kaynakları yüklenir ve `chrome.*`
 *   API'leri gerçek uzantı bağlamında çalışır. `defaultSession` kullanılsaydı
 *   popup boş/`ERR_FILE_NOT_FOUND` olurdu.
 */
function openExtensionPopup(id, url, anchor = null) {
  const existing = extensionPopups.get(id);
  if (existing && !existing.isDestroyed()) {
    existing.close();
    extensionPopups.delete(id);
    return null;
  }

  const owner = activeWindow();
  const content =
    owner && !owner.isDestroyed()
      ? owner.getContentBounds()
      : { x: 0, y: 0, width: 1200, height: 800 };

  // İkon dikdörtgeni arayüzden **içerik koordinatı** olarak gelir. Ekran
  // koordinatına çevirirken yalnız içerik alanının başlangıcını ekleriz;
  // böylece pencere çerçevesi/başlık çubuğu popup'ı sola kaydırmaz.
  const icon = anchor && typeof anchor === "object" ? anchor : null;
  const hasAnchor = icon && Number.isFinite(Number(icon.x)) && Number.isFinite(Number(icon.y));
  const iconX = hasAnchor ? Number(icon.x) : Math.max(8, content.width - 44);
  const iconY = hasAnchor ? Number(icon.y) : 8;
  const iconH = Math.max(12, Number(icon?.height) || 28);

  // Keep a useful initial viewport; fit later changes without leaving the display.
  const clampWidth = (value) => Math.round(Math.min(640, Math.max(360, Number(value) || 360)));
  const clampHeight = (value) => Math.round(Math.min(720, Math.max(420, Number(value) || 420)));
  const width = clampWidth(icon?.popupWidth || 360);
  const height = clampHeight(icon?.popupHeight || 420);

  const workArea = screen.getDisplayMatching(content).workArea;
  const position = popupBounds(content, hasAnchor ? { x: iconX, y: iconY, height: iconH } : null, { width, height }, workArea);
  const { x, y } = position;

  const popup = new BrowserWindow({
    width: position.width,
    height: position.height,
    x,
    y,
    show: false,
    frame: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: false,
    hasShadow: true,
    roundedCorners: true,
    title: "Uzantı",
    // İçerik yüklenene kadar beyaz boş kare görünmesin: koyu yüzey.
    backgroundColor: "#111622",
    paintWhenInitiallyHidden: true,
    webPreferences: {
      // Uzantı bu oturuma yüklendi: popup aynı bölümde açılmalı.
      session: sharedTabSession(),
      // Chrome uzantı bağlamı sandbox içinde `chrome.*` yüzeyini kaybedebiliyor:
      // popup/yan panel/options pencereleri sandbox'sız, izole dünyada açılır.
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  const resizePopup = (size) => {
    if (popup.isDestroyed() || !Number.isFinite(Number(size?.w)) || !Number.isFinite(Number(size?.h))) return;
    const next = popupBounds(content, hasAnchor ? { x: iconX, y: iconY, height: iconH } : null,
      { width: clampWidth(size.w), height: clampHeight(size.h) }, screen.getDisplayMatching(content).workArea);
    const current = popup.getBounds();
    if (current.x !== next.x || current.y !== next.y || current.width !== next.width || current.height !== next.height) popup.setBounds(next);
  };
  popup.webContents.on("ipc-message", (_event, channel, size) => {
    if (channel === "cn:extension-popup-size") resizePopup(size);
  });

  let popupShown = false;
  const showPopup = () => {
    if (popupShown || popup.isDestroyed()) return;
    popupShown = true;
    popup.show();
  };

  // İçeriğin ölçüsünü al ve **ancak ondan sonra** göster. Ölçüm takılırsa
  // 800 ms sonra ilk boyutla açılır; kullanıcı hiçbir zaman beyaz, dev bir
  // pencere görmez.
  const revealAfterMeasure = async () => {
    if (popup.isDestroyed()) return;
    try {
      const measured = await Promise.race([
        popup.webContents.executeJavaScript(
          "JSON.stringify({ w: Math.ceil(document.documentElement.scrollWidth), h: Math.ceil(document.documentElement.scrollHeight) })",
          true,
        ),
        new Promise((resolve) => setTimeout(() => resolve(""), 800)),
      ]);
      if (!popup.isDestroyed() && measured && String(measured).trim()) {
        const size = JSON.parse(String(measured));
        if (size && Number.isFinite(Number(size.w)) && Number.isFinite(Number(size.h))) {
          resizePopup(size);
        }
      }
    } catch {
      /* ölçüm başarısız: ilk boyut korunur, yine de gösterilir */
    }
    showPopup();
  };
  popup.webContents.once("did-finish-load", revealAfterMeasure);

  // Yükleme yarışı (uzantı henüz kayıtlı değilken tıklama) beyaz pencere
  // bırakmasın: yalnız ana çerçeve hatasında bir kez doğrudan URL'yi yeniden
  // dene. İkinci hata kaydedilir ve pencere kapatılır; sonsuz döngü yok.
  let popupRetried = false;
  popup.webContents.on("did-fail-load", (_event, code, description, failedUrl, isMainFrame) => {
    if (!isMainFrame || Number(code) === -3 || popup.isDestroyed()) return;
    if (popupRetried) {
      noteExtensionError(id, `Popup yüklenemedi: ${description || code}`);
      popup.close();
      return;
    }
    popupRetried = true;
    console.warn(`Uzantı popup yüklenemedi (${description || code}); yeniden deneniyor: ${failedUrl || url}`);
    setTimeout(() => {
      if (!popup.isDestroyed()) popup.loadURL(url).catch(() => {});
    }, 150);
  });
  popup.on("blur", () => {
    // Ignore startup and external-app focus changes; close only after focus
    // actually moves to another Cracknostu window.
    setTimeout(() => {
      const focused = BaseWindow.getFocusedWindow();
      if (popupShown && focused && focused !== popup && !popup.isDestroyed()) popup.close();
    }, 0);
  });
  popup.on("closed", () => {
    extensionPopups.delete(id);
    loadedExtensions.delete(`popup:${id}`);
  });

  popup.loadURL(url).catch(() => {});

  extensionPopups.set(id, popup);
  loadedExtensions.set(`popup:${id}`, url);
  return popup;
}

/* ------------------------------------------------------------------ */
/* Uzantı yan paneli (`side_panel.default_path`)                        */
/* ------------------------------------------------------------------ */

/**
 * Açık yan paneller: uzantı kimliği → `BrowserWindow`.
 *
 * Sider AI gibi uzantılar arayüzlerini `side_panel.default_path` içinde
 * açar (`action.default_popup` **yoktur**). Chrome'da olduğu gibi panel,
 * ana pencerenin **sağında**, içerik alanının üstünden başlayarak canlı
 * bir `chrome-extension://<ID>/<yol>` sayfası olarak durur.
 *
 * - Aynı oturum (`persist:cracknostu`) kullanılır: `chrome.*` API'leri
 *   gerçek uzantı bağlamında çalışır, `localStorage`/oturum paylaşılır.
 * - Panel ana pencere taşındıkça/boyutlandıkça yeniden konumlanır.
 * - İkona yeniden tıklamak paneli kapatır (Chrome davranışı).
 * - Panelden açılan `window.open`/`chrome.tabs.create` **gerçek yeni
 *   sekme** olur: `web-contents-created` kancası `openInTab`'a bağlıdır.
 */
const sidePanels = new Map();

/** Gizli MV3 offscreen belgeleri: uzantı kimliği → BrowserWindow. */
const offscreenDocuments = new Map();

/** `chrome.identity.getAuthToken` önbelleği: uzantı + kapsam → token. */
const identityTokenCache = new Map();

/** Yan panel genişliği (pencere genişliğinin en çok %38'i). */
const SIDE_PANEL_WIDTH = 420;

function sidePanelBounds(entry) {
  const win = entry?.win;
  const fallback = { x: 60, y: 60, width: 1280, height: 800 };
  if (!win || win.isDestroyed()) return fallback;
  const bounds = win.getContentBounds();
  const inset = Number(entry.tabs?.topInset?.()) || 92;
  const width = Math.max(280, Math.min(SIDE_PANEL_WIDTH, Math.round(bounds.width * 0.38)));
  const y = bounds.y + Math.min(inset, Math.round(bounds.height * 0.3));
  const height = Math.max(240, bounds.y + bounds.height - y - 8);
  return {
    x: Math.round(bounds.x + bounds.width - width - 6),
    y: Math.round(y),
    width,
    height,
  };
}

function placeSidePanel(id) {
  const panel = sidePanels.get(id);
  if (!panel || panel.isDestroyed()) return;
  const entry = sidePanelOwner.get(id) || activeWindowEntry();
  if (!entry) return;
  try {
    panel.setBounds(sidePanelBounds(entry));
  } catch {
    /* pencere kapanmış olabilir */
  }
}

/** Yan panelin bağlı olduğu pencere girdisi (kimlik → girdi). */
const sidePanelOwner = new Map();

function activeWindowEntry() {
  const focused = BaseWindow.getFocusedWindow();
  if (focused) {
    for (const entry of windows.values()) {
      if (!entry.win.isDestroyed() && entry.win === focused) return entry;
    }
  }
  return [...windows.values()].find((item) => !item.win.isDestroyed() && !item.private) || null;
}

function closeSidePanel(id) {
  const panel = sidePanels.get(id);
  sidePanels.delete(id);
  sidePanelOwner.delete(id);
  loadedExtensions.delete(`side-panel:${id}`);
  if (panel && !panel.isDestroyed()) panel.close();
  return true;
}

function closeAllSidePanels() {
  for (const id of [...sidePanels.keys()]) closeSidePanel(id);
}

/**
 * Yan paneli açar (zaten açıksa kapatır).
 *
 * @param {string} id Uzantı kimliği.
 * @param {string} url `chrome-extension://<ID>/<side_panel.default_path>`.
 */
function openSidePanel(id, url, { toggle = true } = {}) {
  const existing = sidePanels.get(id);
  if (existing && !existing.isDestroyed()) {
    if (!toggle) {
      try {
        existing.show();
        existing.focus();
      } catch {
        /* pencere kapanmış olabilir */
      }
      return existing;
    }
    closeSidePanel(id);
    return null;
  }

  const entry = activeWindowEntry();
  if (!entry) return null;
  const bounds = sidePanelBounds(entry);
  const item = crxStore.list().find((record) => record.id === id);

  const panel = new BrowserWindow({
    ...bounds,
    show: false,
    // Yan panel **kapatma düğmesi** olan normal bir pencere çerçevesi taşır;
    // uzantı sayfası içeriği kendi çizdiği için ek düğme enjekte edilmez.
    frame: true,
    resizable: true,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: false,
    title: item ? `${item.name} — Yan Panel` : "Uzantı — Yan Panel",
    backgroundColor: "#ffffff",
    paintWhenInitiallyHidden: true,
    webPreferences: {
      // Yan panel bir uzantı sayfasıdır: **sekmelerle aynı** oturumda açılır.
      // Özel pencereden açılsa bile `chrome-extension://` kaynağı ve uzantı
      // depolaması ortak oturumda bulunur.
      session: sharedTabSession(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });

  sidePanels.set(id, panel);
  sidePanelOwner.set(id, entry);
  loadedExtensions.set(`side-panel:${id}`, url);

  let panelShown = false;
  const showPanel = () => {
    if (panelShown || panel.isDestroyed()) return;
    panelShown = true;
    panel.show();
  };
  // İçerik hazır olmadan beyaz kutu gösterme: yalnız gerçek yükleme sonrası.
  panel.webContents.once("did-finish-load", showPanel);
  panel.on("closed", () => {
    sidePanels.delete(id);
    sidePanelOwner.delete(id);
    loadedExtensions.delete(`side-panel:${id}`);
  });
  panel.on("resize", () => placeSidePanel(id));
  panel.on("move", () => placeSidePanel(id));

  let panelRetried = false;
  panel.webContents.on("did-fail-load", (_event, code, description, failedUrl, isMainFrame) => {
    if (!isMainFrame || Number(code) === -3 || panel.isDestroyed()) return;
    if (panelRetried) {
      showPanel();
      return;
    }
    panelRetried = true;
    console.warn(`Yan panel yüklenemedi (${description || code}); yeniden deneniyor: ${failedUrl || url}`);
    setTimeout(() => {
      if (!panel.isDestroyed()) panel.loadURL(url).catch(() => {});
    }, 150);
  });
  panel.loadURL(url).catch(() => {});
  return panel;
}

/**
 * Uzantı ikonuna tıklama — Chrome sırası:
 *
 *  1. `action.default_popup` varsa kendi açılır penceresi,
 *  2. `side_panel.default_path` varsa sağdaki canlı yan panel,
 *  3. ikisine de yoksa `browserAction.onClicked` (uzantı kendi sekmesini
 *     `chrome.tabs.create` / `window.open` ile açar → **gerçek yeni sekme**).
 *
 * @returns {Promise<{kind: "popup"|"side-panel"|"clicked"|"options"|"none", url: string|null}>}
 */
async function clickExtensionAction(id, anchor = null) {
  if (!isValidExtensionId(id)) return { kind: "none", url: null };

  const runtimeId = crxStore.record(id)?.runtimeId || id;
  const action = chromeBridge?.bridge?.api?.browserAction;
  const activeTab = chromeBridge?.bridge?.ctx?.store?.getActiveTabOfCurrentWindow?.();
  const popup = action?.actionMap?.has(runtimeId) && activeTab
    ? action.getPopupUrl(runtimeId, activeTab.id)
    : crxStore.popupUrl(id);
  if (popup && chromeBridge?.extensionFor(popup)?.id === runtimeId) {
    openExtensionPopup(id, popup, anchor);
    return { kind: "popup", url: popup };
  }

  const panel = crxStore.sidePanelUrl(id);
  if (panel) {
    const opened = openSidePanel(id, panel);
    return { kind: "side-panel", url: panel, open: Boolean(opened) };
  }

  // `browserAction.onClicked` / `action.onClicked`: uzantının servis
  // çalışanına gerçek olay gider. `default_popup` yoksa Chrome da bunu yapar.
  // Önce sekme/pencere sayısını alırız; 300 ms içinde uzantı kendisi bir
  // sekme açtıysa options sayfasını **zorla** açmayız.
  const tabCount = () => {
    let total = 0;
    for (const entry of windows.values()) {
      if (entry.win.isDestroyed()) continue;
      total += entry.tabs?.labels?.().length || 0;
    }
    return total;
  };
  const beforeTabs = tabCount();
  const beforeWindows = windows.size;
  let clickedHandler = false;
  const ctx = chromeBridge?.bridge?.ctx;
  try {
    const store = ctx?.store;
    const tab = store?.getActiveTabOfCurrentWindow?.();
    const details = tab ? store?.tabDetailsCache?.get(tab.id) : null;
    clickedHandler = actionListenerRegistered(ctx, runtimeId);
    // Chrome tıklamada servis çalışanını başlatır. Paket, dinleyici
    // kayıtlı değilse olayı sessizce düşürdüğü için MV3 worker'ı burada
    // başlatıp dinleyicinin kaydolmasına kısa süre tanınır.
    const manifest = extensionManifestOf(id);
    const hasWorker = Boolean(manifest?.background?.service_worker);
    if (!clickedHandler && hasWorker && ctx?.session?.serviceWorkers?.startWorkerForScope) {
      try {
        await Promise.race([
          ctx.session.serviceWorkers.startWorkerForScope(`chrome-extension://${runtimeId}/`),
          new Promise((resolve) => setTimeout(resolve, 1500)),
        ]);
        await new Promise((resolve) => setTimeout(resolve, 60));
        clickedHandler = actionListenerRegistered(ctx, runtimeId);
      } catch {
        /* worker yoksa options yolu denenir */
      }
    }
    if (routerAvailable(ctx) && tab) {
      ctx.router.sendEvent(runtimeId, "browserAction.onClicked", details || {});
      ctx.router.sendEvent(runtimeId, "action.onClicked", details || {});
    }
  } catch (error) {
    console.warn("Uzantı tıklaması iletilemedi:", error?.message || error);
  }

  // Chrome davranışı: onClicked uzantıya kendi sekmesini/penceresini açma
  // fırsatı verir. 300 ms bekle; uzantı bir yüzey açtıysa options'a dokunma.
  await util.delay(300);
  const afterTabs = tabCount();
  const afterWindows = windows.size;
  const extensionOpenedSurface = afterTabs > beforeTabs || afterWindows > beforeWindows;

  // `default_popup` yoksa ve uzantı kendisi bir sekme açmadıysa
  // `options_page` / `options_ui.page`yi gerçek bir Cracknostu sekmesinde aç.
  const options = extensionOpenedSurface ? null : crxStore.optionsUrl(id);
  if (options) {
    const entry = activeWindowEntry();
    if (entry) {
      createNativeTab(entry, options, true);
      return { kind: "options", url: options };
    }
  }

  return { kind: "clicked", url: null };
}

/** Uzantının seçenekler sayfasını gerçek sekmede açar. */
function openExtensionOptions(id) {
  const url = crxStore.optionsUrl(id);
  if (!url) return null;
  const entry = activeWindowEntry();
  if (!entry) return null;
  createNativeTab(entry, url, true);
  return url;
}

/** Köprünün iç API'si bu sürümde var mı? (savunmacı kontrol) */
function routerAvailable(ctx) {
  return Boolean(ctx && ctx.router && typeof ctx.router.sendEvent === "function");
}

/** Uzantı `action.onClicked` / `browserAction.onClicked` dinliyor mu? */
function actionListenerRegistered(ctx, extensionId) {
  const listeners = ctx?.router?.listeners;
  if (!listeners || typeof listeners.get !== "function") return false;
  return ["action.onClicked", "browserAction.onClicked"].some((name) =>
    (listeners.get(name) || []).some((listener) => listener.extensionId === extensionId),
  );
}

/* ------------------------------------------------------------------ */
/* MV3 eksik API köprüleri: identity, bookmarks, offscreen             */
/* ------------------------------------------------------------------ */

/** IPC olayının geldiği **kurulu** uzantıyı çözer; web sayfasına kapalıdır. */
function extensionForEvent(event) {
  try {
    const origin =
      event?.type === "service-worker"
        ? event.serviceWorker?.scope
        : event?.senderFrame?.url || event?.sender?.getURL?.();
    return chromeBridge?.extensionFor(String(origin || "")) || null;
  } catch {
    return null;
  }
}

function extensionManifestOf(id) {
  if (!isValidExtensionId(id)) return null;
  const record = crxStore.record(id);
  if (!record?.path) return null;
  return readManifest(record.path);
}

/** Manifestte bildirilen (zorunlu veya isteğe bağlı) izin var mı? */
function extensionAllows(extension, name) {
  const manifest = extension?.manifest || extensionManifestOf(extension?.id) || {};
  return [
    ...(Array.isArray(manifest.permissions) ? manifest.permissions : []),
    ...(Array.isArray(manifest.optional_permissions) ? manifest.optional_permissions : []),
  ].includes(name);
}

function extensionRelativePath(id, raw) {
  const url = crxStore.sidePanelUrl(id);
  if (!url) return "";
  try {
    return new URL(url).pathname.replace(/^\/+/, "");
  } catch {
    return "";
  }
}

/**
 * OAuth penceresi. Ortak oturumda açılır; geri dönüş yalnız
 * `https://<ID>.chromiumapp.org/…` olduğunda yakalanır ve pencere kapanır.
 */
function openExtensionAuthWindow({ url, extensionId, timeoutMs = 300_000 }) {
  return new Promise((resolve, reject) => {
    const parent = activeWindowEntry()?.win;
    const authWindow = new BrowserWindow({
      width: 520,
      height: 720,
      show: false,
      modal: false,
      autoHideMenuBar: true,
      title: "Google ile giriş",
      parent: parent && !parent.isDestroyed() ? parent : undefined,
      backgroundColor: "#ffffff",
      webPreferences: {
        session: sharedTabSession(), // OAuth çerezleri tarayıcı oturumuyla ortak
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        spellcheck: false,
      },
    });
    let finished = false;
    let timer = null;
    const finish = (value) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      try {
        if (!authWindow.isDestroyed()) authWindow.destroy();
      } catch {
        /* pencere kapanmış olabilir */
      }
      resolve(value);
    };
    const fail = (error) => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      try {
        if (!authWindow.isDestroyed()) authWindow.destroy();
      } catch {
        /* yok sayılır */
      }
      reject(error instanceof Error ? error : new Error(String(error)));
    };
    const inspect = (raw) => {
      const callback = extensionPlatform.identityCallback(extensionId, raw);
      if (!callback) return false;
      finish(callback);
      return true;
    };
    const onNavigate = (event, raw) => {
      if (!inspect(raw)) return;
      try {
        event.preventDefault();
      } catch {
        /* event yok sayılır */
      }
    };
    authWindow.webContents.on("will-redirect", onNavigate);
    authWindow.webContents.on("will-navigate", onNavigate);
    authWindow.webContents.on("did-navigate", (_event, raw) => inspect(raw));
    authWindow.webContents.on("did-navigate-in-page", (_event, raw) => inspect(raw));
    authWindow.webContents.setWindowOpenHandler(({ url: next }) => {
      if (!inspect(next)) {
        try {
          void authWindow.loadURL(next);
        } catch {
          /* pencere kapanmış olabilir */
        }
      }
      return { action: "deny" };
    });
    authWindow.webContents.on("did-fail-load", (_event, code, description, validatedURL, isMainFrame) => {
      if (isMainFrame && Number(code) !== -3) {
        fail(new Error(`Giriş sayfası yüklenemedi: ${description || code} (${validatedURL || url})`));
      }
    });
    authWindow.once("ready-to-show", () => {
      try {
        authWindow.show();
      } catch {
        /* görünürlük desteklenmiyorsa yine yüklenir */
      }
    });
    authWindow.on("closed", () => fail(new Error("Giriş penceresi kapatıldı")));
    timer = setTimeout(() => fail(new Error("Giriş zaman aşımına uğradı")), timeoutMs);
    authWindow.loadURL(url).catch(fail);
  });
}

function identityScopeList(details, manifest) {
  const source = Array.isArray(details?.scopes)
    ? details.scopes
    : Array.isArray(manifest?.oauth2?.scopes)
      ? manifest.oauth2.scopes
      : [];
  return [...new Set(source.filter((item) => typeof item === "string" && item.trim()).map((item) => item.trim()))];
}

function identityCacheKey(extensionId, scopes) {
  return `${extensionId}:${[...scopes].sort().join(" ")}`;
}

/**
 * `chrome.identity` işlemleri.
 *
 * `launch` verilen OAuth URL'sini açar ve tam geri dönüş URL'sini döndürür.
 * `token`, uzantı manifestindeki `oauth2.client_id` ile Google implicit akışını
 * çalıştırır; token yalnız bu uzantının `chromiumapp.org` yönlendirmesinden
 * okunur.
 */
async function handleExtensionIdentity(event, action, payload) {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Kimlik yalnızca kurulu uzantıdan istenebilir");
  if (!extensionAllows(extension, "identity")) throw new Error('Uzantıda "identity" izni yok');
  const id = extension.id;
  const details = payload && typeof payload === "object" ? payload : {};

  if (action === "launch") {
    let target;
    try {
      target = new URL(String(details.url || ""));
    } catch {
      throw new Error("Geçersiz OAuth adresi");
    }
    if (!/^https?:$/.test(target.protocol)) throw new Error("OAuth adresi http(s) olmalı");
    const result = await openExtensionAuthWindow({ url: target.toString(), extensionId: id });
    return { url: result.url };
  }

  if (action === "token") {
    const manifest = extensionManifestOf(id);
    const scopes = identityScopeList(details, manifest);
    const key = identityCacheKey(id, scopes);
    const cached = identityTokenCache.get(key);
    if (cached && cached.expiresAt > Date.now() + 30_000) return { token: cached.token };
    const clientId = manifest?.oauth2?.client_id;
    if (typeof clientId !== "string" || !clientId.trim()) {
      throw new Error("Uzantı manifestinde oauth2.client_id yok; Google girişi başlatılamıyor");
    }
    const url = extensionPlatform.buildAuthUrl({
      extensionId: id,
      clientId,
      scopes,
      interactive: details.interactive !== false,
    });
    const result = await openExtensionAuthWindow({ url, extensionId: id });
    if (result.error) {
      throw new Error(result.errorDescription || result.error || "Google girişi reddedildi");
    }
    if (!result.token) throw new Error("OAuth yanıtında access_token bulunamadı");
    const expiresAt = Date.now() + Math.max(60, result.expiresIn || 3600) * 1000;
    identityTokenCache.set(key, { token: result.token, expiresAt });
    return { token: result.token };
  }

  if (action === "remove") {
    const token = String(details.token || "");
    let removed = false;
    const prefix = `${id}:`;
    for (const [key, value] of identityTokenCache) {
      if (key.startsWith(prefix) && (!token || value.token === token)) {
        identityTokenCache.delete(key);
        removed = true;
      }
    }
    return removed;
  }

  if (action === "profile") {
    const prefix = `${id}:`;
    const token =
      [...identityTokenCache.entries()]
        .filter(([key]) => key.startsWith(prefix))
        .map(([, value]) => value)
        .find((item) => item.expiresAt > Date.now())?.token || "";
    if (!token) throw new Error("Önce Google ile giriş yapın");
    const response = await net.fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { authorization: `Bearer ${token}`, accept: "application/json" },
    });
    if (!response.ok) throw new Error(`Kullanıcı bilgisi alınamadı (${response.status})`);
    const profile = await response.json();
    return { id: String(profile.sub || ""), email: String(profile.email || "") };
  }

  throw new Error(`Bilinmeyen kimlik işlemi: ${action}`);
}

/** `chrome.bookmarks` — mühürlü `bookmarks` koleksiyonunun canlı köprüsü. */
async function handleExtensionBookmarks(event, action, payload) {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Yer imleri yalnızca kurulu uzantıdan okunabilir");
  if (!extensionAllows(extension, "bookmarks")) throw new Error('Uzantıda "bookmarks" izni yok');
  const args = payload && typeof payload === "object" ? payload : {};
  const list = () => {
    try {
      return seal.list("bookmarks");
    } catch {
      return [];
    }
  };

  if (action === "getTree") return extensionPlatform.bookmarkTree(list());
  if (action === "get") {
    const id = String(args.id || "");
    if (id === extensionPlatform.BOOKMARK_ROOT) return extensionPlatform.bookmarkTree(list())[0];
    if (id === extensionPlatform.BOOKMARK_BAR || id === extensionPlatform.BOOKMARK_OTHER) {
      return extensionPlatform.bookmarkTree(list())[0].children.find((item) => item.id === id) || null;
    }
    const node = extensionPlatform.flattenBookmarks(list()).find((item) => item.id === id);
    return node || null;
  }
  if (action === "getChildren") {
    const id = String(args.id || extensionPlatform.BOOKMARK_ROOT);
    if (id === extensionPlatform.BOOKMARK_ROOT) {
      return extensionPlatform.bookmarkTree(list())[0].children;
    }
    return extensionPlatform
      .flattenBookmarks(list())
      .filter((item) => item.parentId === id)
      .map((item) => ({ ...item, children: [] }));
  }
  if (action === "getSubTree") {
    const id = String(args.id || extensionPlatform.BOOKMARK_ROOT);
    if (id === extensionPlatform.BOOKMARK_ROOT) return extensionPlatform.bookmarkTree(list());
    if (id === extensionPlatform.BOOKMARK_BAR || id === extensionPlatform.BOOKMARK_OTHER) {
      return extensionPlatform.bookmarkTree(list())[0].children.filter((item) => item.id === id);
    }
    const node = extensionPlatform.flattenBookmarks(list()).find((item) => item.id === id);
    return node ? [{ ...node, children: [] }] : [];
  }
  if (action === "search") return extensionPlatform.searchBookmarks(list(), args.query);
  if (action === "create") {
    const input = extensionPlatform.normalizeBookmarkInput(args);
    const saved = seal.put(
      "bookmarks",
      JSON.stringify({
        url: input.url,
        title: input.title,
        parentId: input.parentId,
        created: new Date().toISOString(),
      }),
    );
    return extensionPlatform.bookmarkData({ code: saved.code, at: saved.at, data: saved.data });
  }
  if (action === "remove") {
    const id = String(args.id || "");
    if (extensionPlatform.isBookmarkRoot(id)) return false;
    return seal.remove("bookmarks", id);
  }
  throw new Error(`Bilinmeyen yer imi işlemi: ${action}`);
}

/** Gizli offscreen belgesini kapatır (uzantı kaldırma/çıkış temizliği). */
function closeOffscreenDocument(extensionId) {
  const document = offscreenDocuments.get(extensionId);
  offscreenDocuments.delete(extensionId);
  if (document && !document.isDestroyed()) {
    try {
      document.destroy();
    } catch {
      /* pencere kapanmış olabilir */
    }
  }
}

function closeAllOffscreenDocuments() {
  for (const id of [...offscreenDocuments.keys()]) closeOffscreenDocument(id);
}

/**
 * `chrome.offscreen.createDocument` — gizli `BrowserWindow`.
 *
 * Aynı ortak oturumda açılır; uzantı sayfası `chrome.*` API'lerini gerçek
 * bağlamında görür. Pencere hiç gösterilmez, görev çubuğuna düşmez.
 */
async function handleExtensionOffscreen(event, action, payload) {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Offscreen yalnızca kurulu uzantıdan açılabilir");
  if (!extensionAllows(extension, "offscreen")) throw new Error('Uzantıda "offscreen" izni yok');
  const id = extension.id;
  if (action === "has") return offscreenDocuments.has(id);
  if (action === "close") {
    closeOffscreenDocument(id);
    return true;
  }
  if (action !== "create") throw new Error(`Bilinmeyen offscreen işlemi: ${action}`);
  if (offscreenDocuments.has(id)) throw new Error("Bu uzantının zaten bir offscreen belgesi var");
  const url = extensionPlatform.normalizeOffscreenUrl(id, payload?.url);
  if (!url) throw new Error("Offscreen URL'si bu uzantıya ait geçerli bir sayfa değil");
  const document = new BrowserWindow({
    show: false,
    width: 2,
    height: 2,
    skipTaskbar: true,
    focusable: false,
    paintWhenInitiallyHidden: true,
    webPreferences: {
      session: sharedTabSession(),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  offscreenDocuments.set(id, document);
  document.on("closed", () => {
    if (offscreenDocuments.get(id) === document) offscreenDocuments.delete(id);
  });
  document.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  try {
    await document.loadURL(url);
  } catch (error) {
    closeOffscreenDocument(id);
    throw new Error(`Offscreen belgesi yüklenemedi: ${error?.message || error}`);
  }
  return true;
}

/** Mağaza kimliğinden indir → kur → yükle (ilerleme `cn:crx-progress`). */
async function installCrxFromStore(id, notify = () => {}) {
  if (!isValidExtensionId(id)) throw new Error("Geçersiz uzantı kimliği");
  notify({ id, stage: "downloading", label: "Uzantı indiriliyor…" });
  const record = await crxStore.installFromStore(id);
  notify({ id, stage: "installing", label: "Paket açıldı, yükleniyor…" });
  await loadChromeExtension(record.id, record.path);
  notify({ id, stage: "done", label: `${record.name} kuruldu`, name: record.name });
  return crxListUi();
}

/* ------------------------------------------------------------------ */
/* Olay köprüsü (Tauri `plugin:event`)                                  */
/* ------------------------------------------------------------------ */

function addListener(webContents, event, key, target) {
  const id = `${webContents.id}:${key}:${event}`;
  listeners.set(id, { webContents, event, key, target });
  if (event === "tab-event") {
    const entry = ownerOf(webContents);
    if (entry?.pendingTabs.size) setImmediate(() => {
      if (webContents.isDestroyed()) return;
      for (const [label, payload] of entry.pendingTabs) {
        if (entry.tabs.has(label)) emit("tab-event", { ...payload, url: entry.tabs.currentUrl(label) }, entry.label);
      }
      entry.pendingTabs.clear();
    });
  }
  return key;
}

function removeListener(webContents, event, key) {
  listeners.delete(`${webContents.id}:${key}:${event}`);
}

// High-volume request bursts coalesce to one UI refresh per tab every 100 ms.
const shieldUpdateTimers = new Map();
function queueShieldUpdate(id) {
  if (!id || shieldUpdateTimers.has(id)) return;
  const timer = setTimeout(() => {
    shieldUpdateTimers.delete(id);
    const contents = webContents.fromId?.(id);
    if (!contents || contents.isDestroyed?.()) return;
    const entry = entryForContents(contents);
    const label = entry?.tabs?.labelOf(contents);
    if (entry && label) emit("shield-changed", { label }, entry.label);
  }, 100);
  timer.unref?.();
  shieldUpdateTimers.set(id, timer);
}

/** Bir olayı dinleyen arayüzlere gönderir (isteğe bağlı pencere etiketi). */
function emit(event, payload, targetLabel = null) {
  for (const [id, listener] of listeners.entries()) {
    if (listener.event !== event) continue;
    const owner = ownerOf(listener.webContents);
    if (targetLabel && owner && owner.label !== targetLabel) continue;
    if (listener.webContents.isDestroyed()) {
      listeners.delete(id);
      continue;
    }
    listener.webContents.send("cn:event", {
      event,
      id: listener.key,
      payload,
    });
  }
}

const cursorAnimator = createCursorAnimator({
  keys: pageCursorKeys,
  getTarget: () => {
    for (const entry of windows.values()) {
      if (entry.private || entry.win.isDestroyed() || !entry.win.isFocused() || entry.win.isMinimized?.() || !entry.win.isVisible()) continue;
      return entry.tabs?.activeVisibleWebContents?.() || null;
    }
    return null;
  },
});
const mediaControls = createMediaControls();
const converter = createConverter({ app, BrowserWindow, dialog, shell, notify: (entry, payload) => emit("convert-progress", payload, entry.label) });
let downloadUpdateTimer = null;
const recentDownloads = createRecentDownloads({
  seal,
  exists: (file) => fs.existsSync(file),
  reveal: (file) => shell.showItemInFolder(file),
  onChange: () => {
    if (downloadUpdateTimer) return;
    downloadUpdateTimer = setTimeout(() => { downloadUpdateTimer = null; emit("downloads-changed", {}); }, 250);
    downloadUpdateTimer.unref?.();
  },
});

/**
 * İndirilen dosya bir imleçse data URL'ye çevirip arayüze bildirir.
 *
 * `will-download` tek başına dosyayı diske yazmaz; `done` beklenir. `.cur`
 * MIME türü platforma göre değiştiği için uzantıdan eşlenir. En fazla 900 KB
 * (base64 ≈ 1,2 MB) kabul edilir; daha büyük dosyalar sessizce yok sayılır.
 */
function rememberCursorDownload(item) {
  const filePath = String(item.getSavePath() || "");
  const extension = path.extname(filePath).toLowerCase();
  if (![".cur", ".png", ".svg", ".gif"].includes(extension)) return;
  let stat;
  try {
    stat = fs.statSync(filePath);
  } catch {
    return;
  }
  if (!stat.isFile() || stat.size === 0 || stat.size > 900_000) return;
  const mime =
    extension === ".svg" ? "image/svg+xml"
      : extension === ".gif" ? "image/gif"
        : extension === ".cur" ? "image/x-icon"
          : "image/png";
  try {
    const dataUrl = `data:${mime};base64,${fs.readFileSync(filePath).toString("base64")}`;
    const source = String(item.getURL() || "");
    let auto = false;
    try {
      auto = isCursorSiteHost(new URL(source).hostname);
    } catch {
      auto = false;
    }
    lastCursorDownload = {
      name: path.basename(filePath),
      dataUrl,
      source,
      // Galeri sitesinin kendi indirme düğmesi de tek tıkla uygulanır.
      auto,
    };
    emit("cursor-download", lastCursorDownload);
  } catch {
    /* okunamayan dosya arayüzü kilitlemez */
  }
}

function ownerOf(webContents) {
  if (!webContents) return null;
  for (const entry of windows.values()) {
    if (!entry.win.isDestroyed() && entry.win.webContents.id === webContents.id) return entry;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Pencere                                                             */
/* ------------------------------------------------------------------ */

function nextLabel() {
  windowCounter += 1;
  return `w${windowCounter}`;
}


/* ------------------------------------------------------------------ */
/* Native sekme hover kartı (ayrı şeffaf pencere)                      */
/* ------------------------------------------------------------------ */

/**
 * Sekme hover kartı **kendi BrowserWindow'unda** çizilir.
 *
 * Önceki sürüm kartı arayüz DOM'unda çiziyor, native `WebContentsView`'in
 * üstüne çıkmak için saydam kabuğu öne alıyordu. Bu, YouTube gibi sayfalarda
 * görsel katman değişimine yol açabiliyordu. Yeni yol:
 *
 *  • `setVisible(false)` **hiç çağrılmaz**; sayfa oynamaya devam eder.
 *  • Kart `transparent + frame:false + focusable:false + alwaysOnTop` bir
 *    penceredir, fare olaylarını yutar (`setIgnoreMouseEvents`).
 *  • İçerik yeniden yüklenmez; `window.__cnTabCard(data)` ile yerinde
 *    güncellenir → titreme/kararma yok.
 */
const TAB_CARD_WIDTH = 300;
const TAB_CARD_HEIGHT = 196;
const TAB_CARD_HTML = `<!doctype html>
<html lang="tr"><head><meta charset="utf-8">
<style>
  html,body{margin:0;padding:0;background:transparent;overflow:hidden;font-family:Inter,system-ui,"Segoe UI",Roboto,sans-serif}
  #card{margin:4px;padding:11px 12px;border-radius:13px;background:rgba(24,18,38,.97);color:#f4ecff;
        box-shadow:0 18px 40px -18px rgba(0,0,0,.65);border:1px solid rgba(185,140,255,.28);box-sizing:border-box}
  #title{font-size:12.5px;font-weight:650;line-height:1.35;max-height:50px;overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical}
  #meta{margin-top:3px;font-size:10.5px;color:#c9b3e6;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  #audio{margin-top:6px;font-size:10.5px;font-weight:500;color:#c9b3e6;display:flex;align-items:center;gap:5px}
  #audio.on{color:#8ee6b0}
  #sep{margin:8px 0 7px;height:1px;background:rgba(201,179,230,.18)}
  .row{display:flex;align-items:center;justify-content:space-between;gap:8px;font-size:10px}
  #mem{display:flex;align-items:center;gap:5px;color:#c9b3e6;font-weight:600;min-width:0}
  #mb{font-size:9.5px;font-weight:700;color:#e8dcff;flex:none}
  #bar{margin-top:6px;height:4px;border-radius:2px;background:rgba(201,179,230,.16);overflow:hidden}
  #fill{display:block;height:100%;width:0;border-radius:2px;background:#b98cff;transition:width .18s ease}
  #card[data-level="uyarı"] #fill{background:#f0b45a}
  #card[data-level="yüksek"] #fill{background:#f27b8a}
  #card[data-level="tasarruf"] #fill{background:rgba(185,140,255,.45)}
  #tip{margin-top:7px;font-size:9px;color:rgba(201,179,230,.62);line-height:1.3}
  .dot{width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}
</style></head>
<body><div id="card" data-level="normal">
  <div id="title"></div>
  <div id="meta"></div>
  <div id="audio"><span class="dot"></span><span id="audioText"></span></div>
  <div id="sep"></div>
  <div class="row"><span id="mem"><span aria-hidden="true">▤</span><span id="memText"></span></span><span id="mb"></span></div>
  <div id="bar"><i id="fill"></i></div>
  <div id="tip">Sürükleyip bırakın → yeni pencere · sağ tık → seçenekler</div>
</div>
<script>
  window.__cnTabCard = function (data) {
    data = data || {};
    var $ = function (id) { return document.getElementById(id); };
    var card = $("card");
    card.setAttribute("data-level", String(data.level || "normal"));
    $("title").textContent = String(data.title || "Yeni sekme");
    $("meta").textContent = String(data.host || "Ana sayfa") + (data.pid ? " · PID " + data.pid : "") + (data.sleeping ? " · Uyuyor" : "");
    var audio = $("audio");
    audio.className = data.audible ? "on" : "";
    $("audioText").textContent = data.muted ? "Bu sekmede ses kapalı" : data.audible ? "Bu sekmede ses çalınıyor" : "Ses yok";
    $("memText").textContent = String(data.memoryText || "Bellek ölçülüyor…");
    $("mb").textContent = data.memoryMB ? Math.round(data.memoryMB) + " MB" : "";
    $("fill").style.width = Math.max(0, Math.min(100, Number(data.barPercent) || 0)) + "%";
  };
</script>
</body></html>`;

let tabCardWindow = null;
let tabCardReady = false;
let tabCardPending = null;

function ensureTabCardWindow() {
  if (tabCardWindow && !tabCardWindow.isDestroyed()) return tabCardWindow;
  tabCardReady = false;
  tabCardWindow = new BrowserWindow({
    width: TAB_CARD_WIDTH,
    height: TAB_CARD_HEIGHT,
    // Başlangıçta ekran merkezine düşmesin: ilk `showInactive` mutlaka
    // `paintTabCard` içindeki sekme koordinatlarından sonra yapılır.
    x: -10000,
    y: -10000,
    show: false,
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    focusable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    acceptFirstMouse: false,
    backgroundColor: "#00000000",
    webPreferences: {
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  try {
    tabCardWindow.setAlwaysOnTop(true, "floating");
    // Fare kartın üstüne gelse bile olaylar arkadaki sekmeye geçer; böylece
    // sekmenin onMouseLeave'i erken tetiklenip kart titremez.
    tabCardWindow.setIgnoreMouseEvents(true);
  } catch {
    /* platform desteklemiyorsa kart yine çizilir */
  }
  tabCardWindow.webContents.once("did-finish-load", () => {
    tabCardReady = true;
    const pending = tabCardPending;
    tabCardPending = null;
    if (pending) void paintTabCard(pending);
  });
  tabCardWindow.on("closed", () => {
    tabCardWindow = null;
    tabCardReady = false;
    tabCardPending = null;
  });
  tabCardWindow.on("show", () => {
    try {
      tabCardWindow?.setIgnoreMouseEvents(true);
    } catch {
      /* yok sayılır */
    }
  });
  tabCardWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(TAB_CARD_HTML)}`).catch(() => {});
  return tabCardWindow;
}

/**
 * Kartı yerinde günceller ve pencereyi fareyi bırakmadan gösterir.
 * @param {{entry: object, x: number, y: number, data: object}} request
 */
async function paintTabCard(request) {
  const card = ensureTabCardWindow();
  if (!tabCardReady) {
    tabCardPending = request;
    return true;
  }
  const entry = request.entry;
  if (!entry || !entry.win || entry.win.isDestroyed()) return false;
  const payload = JSON.stringify(request.data || {});
  try {
    await card.webContents.executeJavaScript(
      `window.__cnTabCard && window.__cnTabCard(${payload});`,
      false,
    );
  } catch {
    return false;
  }
  const bounds = entry.win.getContentBounds();
  let x = Math.round(bounds.x + Number(request.x || 0));
  let y = Math.round(bounds.y + Number(request.y || 0));
  let work = null;
  try {
    work = screen.getDisplayMatching(bounds).workArea;
  } catch {
    work = null;
  }
  if (work) {
    x = Math.min(Math.max(work.x + 4, x), work.x + work.width - TAB_CARD_WIDTH - 4);
    y = Math.min(Math.max(work.y + 4, y), work.y + work.height - TAB_CARD_HEIGHT - 4);
  }
  if (!card.isDestroyed()) {
    card.setBounds({ x, y, width: TAB_CARD_WIDTH, height: TAB_CARD_HEIGHT });
    // Kart hiçbir zaman sekmenin `×` düğmesini veya sayfa tıklamalarını
    // engellemez: gösterimden hemen önce de fare olayları yutulur.
    try {
      card.setIgnoreMouseEvents(true);
    } catch {
      /* platform desteklemiyorsa pencere yine görünür */
    }
    if (!card.isVisible()) card.showInactive();
  }
  return true;
}

function hideTabCard() {
  tabCardPending = null;
  if (tabCardWindow && !tabCardWindow.isDestroyed() && tabCardWindow.isVisible()) {
    tabCardWindow.hide();
  }
}

function createWindow({ label, bootUrl = null, private: isPrivate = false, torWindow = false, torPort = null } = {}) {
  const finalLabel = label || (windows.has(MAIN_LABEL) ? nextLabel() : MAIN_LABEL);
  // Tor penceresi her zaman gizlidir; ayrıca kendi bellekteki oturumunda yaşar.
  const privateMode = Boolean(isPrivate || torWindow);

  const win = new BaseWindow({
    width: 1360,
    height: 900,
    minWidth: 940,
    minHeight: 620,
    show: false,
    // Pencere asla "hep üstte" olmaz: kullanıcı başka bir uygulamaya geçtiğinde
    // Cracknostu önde kalmaz ve kendiliğinden odak çalamaz.
    alwaysOnTop: false,
    // Tor penceresi koyu mor açılır (beyaz flaş yok).
    backgroundColor: torWindow ? "#1b1029" : "#0f1720",
    title: APP_NAME,
    autoHideMenuBar: true,
  });
  const shellView = new WebContentsView({
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
    },
  });
  shellView.setBackgroundColor("#00000000");
  win.contentView.addChildView(shellView);
  // BaseWindow'un kendine ait webContents'i yoktur; uygulamanın mevcut dar
  // arayüz kimliği sözleşmesini aynı, gerçek UI WebContents'iyle koruyoruz.
  Object.defineProperty(win, "webContents", { value: shellView.webContents });
  if (torWindow) hardenWebRTC(shellView.webContents);
  const layoutShell = () => {
    if (win.isDestroyed()) return;
    const { width, height } = win.getContentBounds();
    shellView.setBounds({ x: 0, y: 0, width, height });
  };
  layoutShell();

  // Normal pencereler **her zaman** ortak sekmeler oturumunu kullanır; özel
  // pencere bilinçli olarak geçici `temp:` bölümünde kalır (uzantı yok).
  const partition = torWindow
    ? `tor-ephemeral-${Date.now()}-${finalLabel}`
    : privateMode
      ? `temp:${finalLabel}`
      : TAB_PARTITION;
  // `persist:` öneki yok → Chromium bölümü tamamen bellekte tutar; pencere
  // kapanınca çerez/önbellek/geçmiş izi kalmaz.
  const tabSession = privateMode ? session.fromPartition(partition) : sharedTabSession();
  tabSession.setSpellCheckerEnabled(false);
  registerProtocols(tabSession);
  networkShield.install(tabSession);
  if (torWindow) {
    // Proxy sekmeler oluşmadan ayarlanır: ilk gezinme bile Tor üzerinden gider.
    // Tor yoksa doğrudan bağlantı **yok**: erişilemeyen SOCKS5'e kilitlenir.
    void tabSession
      .setProxy(torPort ? proxyFor(torPort) : blockedProxy())
      .catch(() => {});
    void tabSession.clearCache().catch(() => {});
  }

  const entry = {
    label: finalLabel,
    win,
    bootUrl,
    urls: [],
    private: privateMode,
    torWindow: Boolean(torWindow),
    torStatus: torWindow
      ? {
          status: torPort ? "active" : "missing",
          active: Boolean(torPort),
          port: torPort || null,
          message: torPort
            ? `✓ Tor Ağına Bağlandı · SOCKS5 127.0.0.1:${torPort}`
            : "Tor bağlantısı bulunamadı — IP sızıntısını önlemek için trafik durduruldu",
          downloadUrl: DOWNLOAD_URL,
        }
      : null,
    session: tabSession,
    pendingTabs: new Map(),
    tabs: null,
  };

  entry.tabs = createTabManager({
    torWindow: Boolean(torWindow),
    win,
    shellView,
    session: tabSession,
    bundleFor: tabBundleFor,
    emit: (event, payload) => emit(event, payload, finalLabel),
    hooks: {
      parseUrlInput: parseTabUrl,
      isExtensionUrl: (url) => Boolean(chromeBridge?.extensionFor(url)),
      mediaPauseScript: scripts.read("media_pause.js"),
      openWindow: openInTab,
      onTabCreated: (contents, tabLabel) => {
        attachStoreBridge(contents);
        networkShield.observe(contents);
        if (!privateMode && !tabLabel.startsWith("ai-")) {
          try {
            chromeBridge?.bridge.addTab(contents, win);
          } catch (error) {
            // Sekme oluşturmayı asla engelleme: hata yalnız günlüğe yazılır.
            console.warn("Uzantı sekmesi kaydedilemedi:", error?.message || error);
          }
        }
        // Tüm web sayfalarında sağ tık menüsü (kasa sayfaları dâhil).
        attachTabContextMenu(entry, contents, tabLabel);
        // YouTube: oynatıcı içi ⬇ İndir düğmesi (yt-dlp) her yüklemede kurulur.
        attachYouTubeDownloader(contents);
      },
      onTabSelected: (contents, tabLabel) => {
        cursorAnimator.sync();
        if (privateMode || tabLabel.startsWith("ai-")) return;
        try {
          chromeBridge?.bridge.selectTab(contents, win);
        } catch (error) {
          console.warn("Uzantı sekmesi seçilemedi:", error?.message || error);
        }
      },
      onTabClosed: (contents, tabLabel) => {
        cursorAnimator.sync();
        pageCursorKeys.delete(contents.id);
        if (!privateMode) {
          try {
            chromeBridge?.bridge.removeTab(contents, win);
          } catch (error) {
            console.warn("Uzantı sekmesi kapatılamadı:", error?.message || error);
          }
        }
        entry.pendingTabs.delete(tabLabel);
        emit("tab-event", { kind: "closed", label: tabLabel, url: "", title: "" }, finalLabel);
      },
      clampPaneArea: util.clampPaneArea,
      addressFor: util.addressFor,
      isMalwareHost,
      isVaultUrl,
      // HTML5 tam ekran (video): pencere çerçevesiz tam ekrana geçer/çıkar.
      // Sekme kapanınca da çağrılır (pencere tam ekranda kalmasın).
      // Sayfa odaktayken gelen tarayıcı kısayolları (Ctrl+T, Ctrl+W, …).
      shortcutFor: (input) => shortcuts.shortcutAction(input),
      onShortcut: (action, label) => {
        emit("shortcut", { action, label }, finalLabel);
      },
      onHtmlFullscreen: (_label, on) => {
        if (win.isDestroyed()) return;
        if (on) htmlFullscreenWindows.add(finalLabel);
        else htmlFullscreenWindows.delete(finalLabel);
        if (win.isFullScreen() === on) return;
        win.setFullScreen(on);
      },
    },
    tabPreloadPath: path.join(__dirname, "tab-preload.cjs"),
    autoRecoverFor: () => {
      const settings = turbo.settings();
      return { enabled: settings.autoRecover, retryMs: settings.retryMs };
    },
    turboEnabledFor: () => turbo.settings().enabled,
  });

  windows.set(finalLabel, entry);
  // Tor aktifse yeni pencerenin oturumu da SOCKS5 üzerinden gider.
  void tor.refresh().catch(() => {});

  // Yenileme/çökme/pencere kapanışında tamamlanmamış P2P dosyaları silinir.
  const p2pOwner = win.webContents.id;
  win.webContents.on("did-start-navigation", (_event, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) void p2pDownloads.abortOwner(p2pOwner);
  });
  win.webContents.on("render-process-gone", () => void p2pDownloads.abortOwner(p2pOwner));
  win.on("closed", () => void p2pDownloads.abortOwner(p2pOwner));

  win.on("resize", () => {
    layoutShell();
    entry.tabs?.relayout();
    hideTabCard();
    // Popup'ın çapası pencere içi pikseldi: taşınca/boyut değişince kapat.
    closeExtensionPopups();
    // Yan paneller ana pencerenin sağına yapışık kalır.
    for (const id of sidePanels.keys()) placeSidePanel(id);
  });
  win.on("move", () => {
    hideTabCard();
    closeExtensionPopups();
    for (const id of sidePanels.keys()) placeSidePanel(id);
  });
  win.on("blur", () => { hideTabCard(); cursorAnimator.sync(); });
  for (const event of ["focus", "show", "hide", "minimize", "restore"]) win.on(event, () => cursorAnimator.sync());
  win.on("minimize", () => {
    hideTabCard();
    closeExtensionPopups();
    for (const panel of sidePanels.values()) {
      if (panel && !panel.isDestroyed()) panel.minimize();
    }
  });

  // Kullanıcı tam ekrandan başka bir yolla (F11, pencere düğmesi) çıkarsa da
  // arayüz çubukları geri gelsin: HTML5 tam ekran durumu burada sıfırlanır.
  win.on("leave-full-screen", () => {
    if (!htmlFullscreenWindows.delete(finalLabel)) return;
    emit("html-fullscreen-change", { label: finalLabel, fullscreen: false }, finalLabel);
  });
  win.on("closed", () => {
    htmlFullscreenWindows.delete(finalLabel);
    hideTabCard();
    // Bu pencereye bağlı yan paneller penceresiyle birlikte kapanır.
    for (const [id, owner] of sidePanelOwner.entries()) {
      if (owner?.label === finalLabel) closeSidePanel(id);
    }
    entry.tabs?.flush();
    for (const [id, listener] of listeners.entries()) {
      if (listener.webContents === win.webContents) listeners.delete(id);
    }
    windows.delete(finalLabel);
    cursorAnimator.sync();
    if (!win.webContents.isDestroyed()) win.webContents.close();
    if (privateMode) {
      // Tor/özel pencere kapanınca tüm izler silinir; Tor penceresinde proxy
      // de kaldırılır ve bellek içi bölüm başka pencereye taşınmaz.
      if (torWindow) {
        try {
          tabSession.setProxy({ mode: "direct" });
          tabSession.clearHostResolverCache?.();
        } catch {
          /* oturum kapanıyor */
        }
      }
      tabSession
        .clearStorageData()
        .then(() => tabSession.clearCache())
        .catch(() => {});
    }
    if (windows.size === 0 && !quitting) app.quit();
  });

  /**
   * **Yenileme kısayolları doğrudan sekmeye bağlanır.**
   *
   * `F5`, `Ctrl+R` ve `Ctrl+Shift+R` arayüz odaktayken Chromium'un kabuk
   * sayfasını (React uygulamasını) yeniden yükleyebiliyordu; bu da sekmeyi
   * değil yalnızca arayüzü sıfırlıyordu. Tuş olayı `before-input-event` ile
   * burada yakalanır, **aktif `WebContentsView`** yenilenir ve olayın kabuğa
   * ulaşması engellenir. Dahili sayfalarda (kasa, geçmiş, ayarlar) webview
   * yoktur: `reloadActive()` `false` döner, olay arayüze bırakılır.
   */
  win.webContents.on("before-input-event", (event, input) => {
    if (!input || (input.type && input.type !== "keyDown")) return;
    const action = shortcuts.shortcutAction(input);
    if (action !== "reload" && action !== "hard-reload") return;
    let started = false;
    try {
      started = entry.tabs.reloadActive(action === "hard-reload");
    } catch {
      started = false;
    }
    if (!started) return;
    event.preventDefault();
  });

  win.webContents.once("did-finish-load", () => { if (!win.isDestroyed()) win.show(); });

  if (IS_DEV) {
    // `electron:dev` Vite ile aynı anda başlar; sunucu hazır olmadan gelen
    // istek boş/hatalı sayfa bırakır. Bu yüzden birkaç kez yeniden denenir.
    let attempts = 0;
    const loadDev = () => {
      attempts += 1;
      win.webContents.loadURL(DEV_URL).catch(() => {});
    };
    win.webContents.on("did-fail-load", (_event, _code, _description, _url, isMainFrame) => {
      if (!isMainFrame || attempts >= 40) return;
      setTimeout(loadDev, 350);
    });
    loadDev();
  } else {
    win.webContents.loadFile(path.join(ROOT, "dist", "index.html"));
  }

  return entry;
}

function activeWindow() {
  return BaseWindow.getFocusedWindow() || [...windows.values()][0]?.win || null;
}

/* ------------------------------------------------------------------ */
/* Çevrimdışı kasa + dosya protokolleri                                */
/* ------------------------------------------------------------------ */

function registerProtocols(tabSession) {
  const handler = async (request) => {
    const answer = vault.serve(request.url);
    if (answer.file) {
      // CSS/JS/font/resim/medya: Range destekli akış (video ileri/geri sarılır).
      return fileResponse(answer.file, request, {
        mime: answer.mime,
        headers: { "cache-control": "no-store" },
      });
    }
    const html = String(answer.mime || "").startsWith("text/html");
    return new Response(answer.body, {
      status: answer.status,
      headers: {
        "content-type": answer.mime,
        "cache-control": "no-store",
        ...(html ? { "content-security-policy": VAULT_CSP } : {}),
      },
    });
  };

  for (const target of [protocol, tabSession.protocol]) {
    try {
      target.handle("vault", handler);
    } catch {
      /* zaten kayıtlı */
    }
  }

  const serveAsset = async (request) => {
    let file = "";
    try {
      const parsed = new URL(request.url);
      file = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    } catch {
      return new Response("Bad request", { status: 400 });
    }

    if (!allowedAssets.has(file) || !fs.existsSync(file)) {
      return new Response("Not found", { status: 404 });
    }

    try {
      return await fileResponse(file, request, { mime: guessMime(file) });
    } catch {
      return new Response("Not found", { status: 404 });
    }
  };

  for (const target of [protocol, tabSession.protocol]) {
    try {
      target.handle("asset", serveAsset);
    } catch {
      /* zaten kayıtlı */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Sekme yardımcıları                                                  */
/* ------------------------------------------------------------------ */

function tabsFor(event) {
  const owner = ownerOf(event?.sender);
  return owner ? owner.tabs : null;
}

function requireTabs(event) {
  const tabs = tabsFor(event);
  if (!tabs) throw new Error("Sekme bulunamadı");
  return tabs;
}

function requireWindow(event) {
  const owner = ownerOf(event?.sender);
  if (!owner) throw new Error("Pencere bulunamadı");
  return owner;
}

function requireUpdateWindow(event) {
  const owner = requireWindow(event);
  // Sayfa/uzantı/alt çerçeve, kullanıcı onayını taklit ederek paket indiremez.
  if (!event.senderFrame || event.senderFrame.parent || event.senderFrame !== event.sender.mainFrame ||
      !trustedUiUrl(event.senderFrame.url, pathToFileURL(path.join(ROOT, "dist", "index.html")).href, DEV_URL)) {
    throw new Error("Güncelleme komutu yalnızca uygulama arayüzünden çağrılabilir");
  }
  return owner;
}

function requireP2PWindow(event) {
  const owner = requireWindow(event);
  if (!trustedP2PUi(event, owner, pathToFileURL(path.join(ROOT, "dist", "index.html")).href, DEV_URL)) {
    throw new Error("P2P dosya komutu yalnızca uygulama arayüzünden çağrılabilir");
  }
  return event.sender.id;
}

async function evalJson(label, code, timeoutMs = 1200) {
  const entry = [...windows.values()].find((item) => item.tabs?.has(label));
  if (!entry) return null;
  return entry.tabs.evalJson(label, code, timeoutMs);
}

async function evaluate(label, code, timeoutMs = 1500) {
  const entry = [...windows.values()].find((item) => item.tabs?.has(label));
  if (!entry) return null;
  return entry.tabs.evaluate(label, code, timeoutMs);
}

/* ------------------------------------------------------------------ */
/* Kasa yakalama (vault_save)                                          */
/* ------------------------------------------------------------------ */

const CAPTURE_BOOTSTRAP = (captureJs) => `(function () {
  if (window.__cnVaultRunning) return;
  window.__cnVaultRunning = true;
  window.__cnVaultReady = false;
  window.__cnVaultError = null;
  window.__cnVaultMeta = null;
  window.__cnVaultHtml = null;
  window.__cnVaultHtmlB64 = null;
${captureJs}
  window.__cnVaultProgress = { label: "Sayfa hazırlanıyor…" };
  try {
    window.__cnVaultCapture()
      .then(function (raw) {
        var data = JSON.parse(raw);
        var html = data.html || "";
        delete data.html;
        window.__cnVaultMeta = JSON.stringify(data);
        window.__cnVaultHtmlB64 = window.__cnVaultEncodeBase64(html);
        window.__cnVaultReady = true;
        window.__cnVaultProgress = { label: "Paket hazır" };
      })
      .catch(function (error) {
        window.__cnVaultError = String(error && error.message ? error.message : error);
      })
      .then(function () {
        window.__cnVaultRunning = false;
      });
  } catch (error) {
    window.__cnVaultError = String(error && error.message ? error.message : error);
    window.__cnVaultRunning = false;
  }
})();`;

const CAPTURE_STATE = `(function () { return JSON.stringify({
  running: !!window.__cnVaultRunning,
  ready: !!window.__cnVaultReady,
  error: window.__cnVaultError || '',
  progress: (window.__cnVaultProgress && window.__cnVaultProgress.label) || ''
}); })()`;

const CAPTURE_CLEANUP =
  "window.__cnVaultReady = false; window.__cnVaultRunning = false; window.__cnVaultMeta = null; " +
  "window.__cnVaultHtml = null; window.__cnVaultHtmlB64 = null; window.__cnVaultProgress = null;";

async function fetchBinary(url) {
  try {
    const response = await net.fetch(url, { bypassCustomProtocolHandlers: true });
    if (!response.ok) return null;
    const mime = (response.headers.get("content-type") || "").split(";")[0].trim() || guessMime(url);
    if (mime.startsWith("text/html")) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (!bytes.length || bytes.length > 16 * 1024 * 1024) return null;
    return { mime, bytes };
  } catch {
    return null;
  }
}

/** Uzak varlığı diske akışla indirir (büyük medya bellekte tutulmaz). */
async function streamAsset(url, target) {
  const response = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(120_000),
    headers: { "user-agent": "Mozilla/5.0 (compatible; Cracknostu/1.0; offline-vault)", accept: "*/*" },
  });
  if (!response.ok || !response.body) throw new Error(`İndirilemedi (${response.status})`);
  const mime = (response.headers.get("content-type") || "").split(";")[0].trim();
  const declared = Number(response.headers.get("content-length") || 0);
  if (declared > 512 * 1024 * 1024) throw new Error("Varlık çok büyük");
  let size = 0;
  const counter = new Transform({
    transform(chunk, _encoding, callback) {
      size += chunk.length;
      if (size > 512 * 1024 * 1024) return callback(new Error("Varlık çok büyük"));
      callback(null, chunk);
    },
  });
  await pipeline(Readable.fromWeb(response.body), counter, fs.createWriteStream(target, { mode: 0o600 }));
  return { mime, size };
}

async function fetchText(url) {
  try {
    const response = await net.fetch(url, { bypassCustomProtocolHandlers: true });
    if (!response.ok) return null;
    const text = await response.text();
    if (!text || text.length > 4 * 1024 * 1024) return null;
    return text;
  } catch {
    return null;
  }
}

/**
 * Sayfayı çevrimdışı kasaya kaydeder.
 *
 * `entry` pencere girdisidir; sağ tık menüsü de aynı yolu kullanır
 * (`vault_save` komutu ince bir sarmalayıcıdır).
 */
async function vaultSaveFor(entry, label) {
  const target = entry.tabs.currentUrl(label);
  if (!/^https?:/i.test(target)) {
    throw new Error("Yalnızca açık web sayfaları kasaya kaydedilebilir");
  }

  emit("vault-progress", { label: "Sayfa hazırlanıyor…", running: true }, entry.label);
  await evaluate(label, CAPTURE_BOOTSTRAP(scripts.read("vault_capture.js")), 8000);

  const started = Date.now();
  let state = { running: true, ready: false, error: "", progress: "" };
  let lastProgress = "";

  while (Date.now() - started < 90_000) {
    const raw = await evalJson(label, CAPTURE_STATE, 4000);
    if (raw && typeof raw === "object") state = { ...state, ...raw };

    if (state.error) {
      await evaluate(label, CAPTURE_CLEANUP, 2000);
      emit("vault-progress", { label: "Kasa kaydı başarısız", running: false }, entry.label);
      throw new Error(`Sayfa kaydedilemedi: ${state.error}`);
    }
    if (state.ready) break;

    if (state.progress && state.progress !== lastProgress) {
      lastProgress = state.progress;
      emit("vault-progress", { label: lastProgress, running: true }, entry.label);
    }
    await util.delay(280);
  }

  if (!state.ready) {
    await evaluate(label, CAPTURE_CLEANUP, 2000);
    emit("vault-progress", { label: "Kasa kaydı iptal edildi", running: false }, entry.label);
    throw new Error("Kasa kaydı zaman aşımına uğradı");
  }

  const metaRaw = await evalJson(label, "window.__cnVaultMeta || ''", 6000);
  let meta = {};
  try {
    meta = typeof metaRaw === "string" ? JSON.parse(metaRaw) : metaRaw || {};
  } catch {
    meta = {};
  }

  const length = Number(await evalJson(label, "window.__cnVaultHtmlB64 ? window.__cnVaultHtmlB64.length : 0", 6000)) || 0;
  if (!length) {
    await evaluate(label, CAPTURE_CLEANUP, 2000);
    throw new Error("Sayfa içeriği okunamadı");
  }

  const chunkBytes = 256 * 1024;
  let encoded = "";
  for (let offset = 0; offset < length; offset += chunkBytes) {
    const end = Math.min(offset + chunkBytes, length);
    const piece = await evalJson(label, `window.__cnVaultHtmlB64.slice(${offset}, ${end})`, 10000);
    encoded += String(piece || "");
    emit(
      "vault-progress",
      { label: `Arşiv aktarılıyor… %${Math.min(100, Math.round(((offset + (end - offset)) * 100) / length))}`, running: true },
      entry.label,
    );
  }

  await evaluate(label, CAPTURE_CLEANUP, 2000);

  let html = Buffer.from(encoded, "base64").toString("utf8");

  if (Array.isArray(meta.misses) && meta.misses.length) {
    emit("vault-progress", { label: "Kalan görseller indiriliyor…", running: true }, entry.label);
    html = await hydrateAssets(html, meta.misses, fetchBinary);
  }
  if (Array.isArray(meta.missedSheets) && meta.missedSheets.length) {
    emit("vault-progress", { label: "Stil dosyaları indiriliyor…", running: true }, entry.label);
    html = await appendRemoteSheets(html, meta.missedSheets, fetchText);
  }

  const parsed = new URL(target);
  const host = parsed.hostname.replace(/^www\./, "") || "sayfa";

  // Kayıt klasörü önce açılır; varlıklar doğrudan `assets/` altına yazılır.
  const saved = vault.write({
    url: meta.url || target,
    title: meta.title || host,
    host,
    savedAt: meta.capturedAt || util.nowIso(),
    html: "<!doctype html><html><head></head><body></body></html>",
    images: 0,
    styles: Number(meta.styles) || 0,
  });

  const dir = path.join(vault.dir, saved.id);
  emit("vault-progress", { label: "CSS, JS, font ve medya yerelleştiriliyor…", running: true }, entry.label);
  let archived;
  try {
    archived = await buildArchive({
      dir,
      html,
      baseUrl: target,
      fetchBinary,
      fetchText,
      download: streamAsset,
      onProgress: (label) => emit("vault-progress", { label, running: true }, entry.label),
    });
  } catch (error) {
    vault.remove(saved.id);
    emit("vault-progress", { label: "Kasa kaydı başarısız", running: false }, entry.label);
    throw new Error(`Arşiv oluşturulamadı: ${error.message || error}`);
  }

  if (archived.truncated) {
    emit("vault-progress", { label: "Bazı kaynaklar sınıra takıldı; sayfa kısmi çevrimdışı", running: true }, entry.label);
  }

  await fs.promises.writeFile(path.join(dir, "index.html"), archived.html, "utf8");
  const stored = {
    ...saved,
    bytes: Buffer.byteLength(archived.html, "utf8"),
    images: archived.assets,
    styles: Number(meta.styles) || 0,
  };
  util.writeJson(path.join(dir, "meta.json"), stored);

  emit("vault-progress", { label: `Kasaya kaydedildi: ${stored.title}`, running: false }, entry.label);
  return stored;
}

/** `vault_save` komutu: pencereyi olaydan çözer. */
async function vaultSave(event, label) {
  return vaultSaveFor(requireWindow(event), label);
}

/* ------------------------------------------------------------------ */
/* Sağ tık menüsü + mağaza köprüsü                                     */
/* ------------------------------------------------------------------ */

/** Kaynak görüntüleyicide HTML kaçışı (sayfa metni yorumlanmaz). */
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Bağlantı/görsel adresini **gerçek yeni sekmede** açar. */
function openTabFor(entry, url) {
  const raw = String(url || "").trim();
  if (!/^https?:\/\//i.test(raw)) return;
  createNativeTab(entry, raw, true);
}

/** `Sayfayı Farklı Kaydet`: HTML + kaynaklar diske yazılır. */
async function savePageFile(entry, contents, params) {
  const target = String(params.pageURL || contents.getURL() || "");
  let name = "sayfa";
  try {
    const parsed = new URL(target);
    name = decodeURIComponent(parsed.pathname.split("/").filter(Boolean).pop() || parsed.hostname || "sayfa");
  } catch {
    name = "sayfa";
  }
  if (!/\.html?$/i.test(name)) name += ".html";
  const picked = await dialog.showSaveDialog(entry.win, {
    title: "Sayfayı Farklı Kaydet",
    defaultPath: path.join(app.getPath("downloads"), name),
    filters: [
      { name: "Web sayfası", extensions: ["html", "htm"] },
      { name: "Tüm dosyalar", extensions: ["*"] },
    ],
  });
  if (picked.canceled || !picked.filePath) return;
  await contents.savePage(picked.filePath, "HTMLComplete");
}

/**
 * `Sayfa Kaynağını Görüntüle`: kaynak ayrı bir pencerede, kaçışlanmış
 * `<pre>` olarak gösterilir (sayfa betikleri çalışmaz).
 */
async function openSourceWindow(entry, contents) {
  const target = contents.getURL();
  let html = "";
  try {
    html = String((await contents.executeJavaScript("document.documentElement.outerHTML", true)) || "");
  } catch {
    html = "";
  }
  if (!html) {
    try {
      const response = await net.fetch(target, { bypassCustomProtocolHandlers: true });
      html = await response.text();
    } catch {
      html = "";
    }
  }
  const host = (() => {
    try { return new URL(target).hostname; } catch { return target; }
  })();
  const page = `<!doctype html><html lang="tr"><head><meta charset="utf-8">` +
    `<title>Sayfa Kaynağı — ${escapeHtml(host)}</title>` +
    `<style>html,body{margin:0;background:#0f1720;color:#d8e4f0;font:13px/1.55 ui-monospace,SFMono-Regular,Consolas,monospace}` +
    `header{position:sticky;top:0;padding:10px 16px;background:#132030;border-bottom:1px solid #23364a;font:600 13px system-ui;color:#9fc4e8}` +
    `pre{margin:0;padding:16px;white-space:pre-wrap;word-break:break-word}</style></head>` +
    `<body><header>${escapeHtml(target)}</header><pre>${escapeHtml(html.slice(0, 512 * 1024))}</pre></body></html>`;

  const viewer = new BrowserWindow({
    width: 1000,
    height: 780,
    title: `Sayfa Kaynağı — ${host}`,
    backgroundColor: "#0f1720",
    // `parent` verilmez: ana pencere bir `BaseWindow`'dur, `BrowserWindow`
    // ebeveyni beklenmez (Electron tip denetimi).
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Kaynak yalnızca yerel `data:` belgesidir; uzak kod çalıştırmaz.
      webSecurity: true,
    },
  });
  viewer.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(page)}`).catch(() => {});
}

/** `Gizli Dil ile Şifrele`: seçili metin mühürlenir, kod panoya gider. */
function sealSelection(entry, contents, label, params) {
  const text = String(params.selectionText || "").trim();
  if (!text) return;
  try {
    const record = seal.put(
      "notes",
      JSON.stringify({ text, url: params.pageURL || contents.getURL(), at: util.nowIso() }),
    );
    clipboard.writeText(record.code);
    emit("context-action", { label, action: "sealed", code: record.code }, entry.label);
  } catch (error) {
    emit(
      "context-action",
      { label, action: "seal-error", message: error?.message || String(error) },
      entry.label,
    );
  }
}

/**
 * Sağ tık menüsünün eylemleri.
 *
 * Her eylem sekmenin kendi `webContents`'i üzerinde çalışır: geri/ileri
 * gerçek gezinme geçmişini kullanır, yenileme aktif görünümü yeniler.
 */
function contextActions(entry, contents, label) {
  const send = (payload) => emit("context-action", { label, ...payload }, entry.label);
  return {
    back: () => entry.tabs.history(label, "back"),
    forward: () => entry.tabs.history(label, "forward"),
    reload: () => entry.tabs.reload(label, false),
    "save-page": (params) => {
      void savePageFile(entry, contents, params).catch((error) =>
        send({ action: "notice", message: `Sayfa kaydedilemedi: ${error?.message || error}` }),
      );
    },
    "vault-save": () => {
      void vaultSaveFor(entry, label).catch((error) =>
        send({ action: "notice", message: `Kasaya kaydedilemedi: ${error?.message || error}` }),
      );
    },
    editor: () => send({ action: "editor" }),
    "view-source": () => {
      void openSourceWindow(entry, contents).catch((error) =>
        send({ action: "notice", message: `Kaynak açılamadı: ${error?.message || error}` }),
      );
    },
    inspect: (params) => {
      try {
        if (!contents.isDevToolsOpened()) contents.openDevTools({ mode: "detach" });
        contents.inspectElement(Number(params.x) || 0, Number(params.y) || 0);
      } catch (error) {
        send({ action: "notice", message: `DevTools açılamadı: ${error?.message || error}` });
      }
    },
    "copy-text": () => contents.copy(),
    "search-text": (params) => send({ action: "search", text: String(params.selectionText || "") }),
    "seal-text": (params) => sealSelection(entry, contents, label, params),
    "open-link": (params) => openTabFor(entry, params.linkURL),
    "copy-link": (params) => clipboard.writeText(String(params.linkURL || "")),
    "open-image": (params) => openTabFor(entry, params.srcURL),
    "save-image": (params) => contents.downloadURL(String(params.srcURL || "")),
    "copy-image": (params) => clipboard.writeText(String(params.srcURL || "")),
  };
}

async function saveContextImage(entry, contents, rawUrl, title = "Resmi Farklı Kaydet") {
  const url = String(rawUrl || "");
  if (!url || contents.isDestroyed()) return;
  try {
    const result = await dialog.showSaveDialog(entry.win, { title });
    if (result.canceled || !result.filePath || contents.isDestroyed()) return;
    const ses = contents.session;
    const onDownload = (_event, item, source) => {
      if (source !== contents || item.getURL() !== url) return;
      clearTimeout(timer);
      ses.removeListener("will-download", onDownload);
      item.setSavePath(result.filePath);
    };
    const timer = setTimeout(() => ses.removeListener("will-download", onDownload), 30000);
    ses.on("will-download", onDownload);
    contents.downloadURL(url);
  } catch (error) { console.warn("Resim kaydedilemedi:", error?.message || error); }
}

/** Sekmenin `webContents`'ine sağ tık menüsünü bağlar. */
function attachTabContextMenu(entry, contents, label) {
  const state = () => {
    try {
      return {
        canGoBack: contents.navigationHistory.canGoBack(),
        canGoForward: contents.navigationHistory.canGoForward(),
      };
    } catch {
      return { canGoBack: true, canGoForward: true };
    }
  };
  if (webContextMenu) {
    const actions = contextActions(entry, contents, label);
    webContextMenu({
      window: contents,
      showInspectElement: true,
      showSaveImageAs: true,
      showCopyImageAddress: true,
      showSearchWithGoogle: false,
      // Keep application actions and extension menus, adding native edit/media items.
      menu: (defaults, params) => {
        const edit = [defaults.cut(), defaults.copy(), defaults.paste(), defaults.selectAll()];
        const imageAs = defaults.saveImageAs();
        imageAs.click = () => { void saveContextImage(entry, contents, params.srcURL); };
        const videoAs = defaults.saveVideoAs();
        videoAs.click = () => { void saveContextImage(entry, contents, params.srcURL, "Videoyu Farklı Kaydet"); };
        const standard = [imageAs, defaults.copyImage(), defaults.copyImageAddress(), videoAs,
          defaults.copyVideoAddress(), defaults.inspect()];
        const existing = buildClickableTemplate(params, actions, state()).filter((item) =>
          !["copy-text", "save-image", "copy-image", "inspect"].includes(item.id));
        let extra = [];
        try { extra = chromeBridge?.bridge?.getContextMenuItems(contents, params) || []; } catch { /* no extension */ }
        return [...edit, { type: "separator" }, ...standard, { type: "separator" }, ...existing, { type: "separator" }, ...extra];
      },
    });
    return;
  }
  installContextMenu(contents, {
    actions: contextActions(entry, contents, label),
    state,
    menu: Menu,
    window: entry.win,
    // Uzantıların `chrome.contextMenus` girdileri listenin sonuna eklenir.
    extra: (params) => {
      try {
        return chromeBridge?.bridge?.getContextMenuItems(contents, params) || [];
      } catch {
        return [];
      }
    },
  });
}

/**
 * Chrome Web Store köprüsü: tek sayfa uygulamasında adres değişince
 * ("`/detail/<ad>/<id>`") düğme anında yeniden kurulur.
 *
 * `store_install.js` belge başında `webFrame` ile enjekte edilir; SPA
 * gezinmesinde belge yenilenmediği için düğme eski eklentiye ait kalabilir.
 * Ana süreç `did-navigate-in-page` olayını yakalar ve `mount()` çağırır.
 */
function attachStoreBridge(contents) {
  const remount = (url, delay = 200) => {
    if (!isStoreUrl(url)) return;
    setTimeout(() => {
      if (contents.isDestroyed()) return;
      if (!isStoreUrl(contents.getURL())) return;
      contents
        .executeJavaScript("window.__cnStoreInstallMounted && window.__cnStoreInstallMounted();", true)
        .catch(() => {});
    }, delay);
  };
  contents.on("did-navigate-in-page", (_event, url, isMainFrame) => {
    if (isMainFrame) remount(url, 180);
  });
  contents.on("did-finish-load", () => remount(contents.getURL(), 60));
}

/**
 * YouTube oynatıcısına **ana süreçten** yt-dlp indirme düğmesi yerleştirir.
 *
 * Belge başındaki enjeksiyon (`tabBundleFor` → `youtube_download.js`) tek
 * başına yeterli değildir: YouTube oynatıcıyı sonradan kurabilir. Bu yüzden
 * `did-finish-load` ve SPA gezinmelerindeki `did-navigate-in-page` olaylarında
 * betik yeniden çalıştırılır; sayfa içindeki 1 sn'lik yoklama ve
 * `MutationObserver` düğmeyi kontrol şeridine geri koyar.
 */
const YOUTUBE_PAGE = /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)\//i;

function mountYouTubeDownloader(contents) {
  if (!contents || contents.isDestroyed()) return;
  if (!YOUTUBE_PAGE.test(contents.getURL() || "")) return;
  let code;
  try {
    code = scripts.read("youtube_download.js");
  } catch {
    return;
  }
  contents
    .executeJavaScript(
      `${code}\n;try { window.__cnYtDlpApi && window.__cnYtDlpApi.mount && window.__cnYtDlpApi.mount(); } catch (error) {}`,
      false,
    )
    .catch(() => {});
}

function attachYouTubeDownloader(contents) {
  if (!contents || contents.__cnYtDlpBound) return;
  contents.__cnYtDlpBound = true;
  const run = () => mountYouTubeDownloader(contents);
  contents.on("did-finish-load", run);
  contents.on("did-navigate-in-page", (_event, _url, isMainFrame) => {
    if (isMainFrame) run();
  });
}

/* ------------------------------------------------------------------ */
/* Komutlar                                                            */
/* ------------------------------------------------------------------ */



function closeDetachedChrome(kind) {
  const win = detachedChrome[kind];
  if (win && !win.isDestroyed()) {
    win.close();
  }
  detachedChrome[kind] = null;
  const mainEntry = windows.get(MAIN_LABEL) || [...windows.values()][0];
  if (mainEntry && !mainEntry.win.isDestroyed()) {
    sendChromeEvent(mainEntry.win, "cn:chrome-detached", { kind, detached: false });
  }
  return true;
}

/**
 * İmleç galerisindeki tek tık akışı: sayfa yalnızca alan adı doğrulanmış
 * bir `.cur/.png/.gif/.svg` adresi gönderir; ana süreç dosyayı kendisi
 * indirir, boyut/tür doğrular ve arayüze **otomatik uygulanacak** imleç
 * olarak yayınlar.
 */
async function applyCursorFromSite(event, args) {
  const frame = event.senderFrame;
    const senderUrl = String((frame && frame.url) || event.sender.getURL() || "");
    let sender;
    try {
      sender = new URL(senderUrl);
    } catch {
      return { ok: false, error: "Geçersiz gönderen adresi" };
    }
    if ((frame && frame.parent) || !isCursorSiteHost(sender.hostname)) {
      return { ok: false, error: "İmleç yalnızca galeri sitesinden uygulanabilir" };
    }

    let target;
    try {
      target = new URL(String(args?.url || ""));
    } catch {
      return { ok: false, error: "Geçersiz imleç adresi" };
    }
    if (!/^https?:$/.test(target.protocol) || !isCursorSiteHost(target.hostname)) {
      return { ok: false, error: "İmleç adresi galeri alan adında olmalı" };
    }

    const id = String(args?.id || "").slice(0, 80);
    const notify = (payload) => {
      try {
        if (!event.sender.isDestroyed()) event.sender.send("cn:cursor-progress", { id, ...payload });
      } catch {
        /* pencere kapanmış olabilir */
      }
    };
    notify({ stage: "loading" });

    try {
      const response = await net.fetch(target.toString(), {
        headers: { "user-agent": userAgentForStore() },
        bypassCustomProtocolHandlers: true,
      });
      if (!response.ok) throw new Error(`Sunucu ${response.status} döndürdü`);
      const declared = Number(response.headers.get("content-length") || 0);
      if (declared > 900_000) throw new Error("İmleç dosyası çok büyük (en fazla 900 KB)");
      const finalUrl = (() => {
        try {
          return new URL(response.url || target.toString());
        } catch {
          return target;
        }
      })();
      if (!isCursorSiteHost(finalUrl.hostname)) throw new Error("Yönlendirme galeri dışına çıktı");

      const contentType = String(response.headers.get("content-type") || "").toLowerCase();
      const pathExt = (finalUrl.pathname.match(/\.(cur|png|gif|svg)$/i) || [])[1]?.toLowerCase() || "";
      const typeExt =
        contentType.includes("svg") ? "svg"
          : contentType.includes("gif") ? "gif"
            : contentType.includes("icon") || contentType.includes("cur") ? "cur"
              : contentType.includes("png") ? "png" : "";
      const extension = pathExt || typeExt;
      if (!["cur", "png", "gif", "svg"].includes(extension)) {
        throw new Error("Bağlantı bir imleç görseli değil");
      }
      if (/^(?:text\/|application\/(?:json|javascript|xhtml))/i.test(contentType)) {
        throw new Error("Sunucu görsel içerik döndürmedi");
      }
      if (contentType && !/^(?:image\/|application\/octet-stream|application\/x-|$)/i.test(contentType) && !pathExt) {
        throw new Error("Sunucu görsel içerik döndürmedi");
      }

      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length) throw new Error("İmleç dosyası boş");
      if (bytes.length > 900_000) throw new Error("İmleç dosyası çok büyük (en fazla 900 KB)");
      const mime =
        extension === "svg" ? "image/svg+xml"
          : extension === "gif" ? "image/gif"
            : extension === "cur" ? "image/x-icon" : "image/png";
      const base = (() => {
        const raw = String(args?.name || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
        if (raw) return raw.slice(0, 120);
        const last = finalUrl.pathname.split("/").filter(Boolean).pop() || "imlec";
        let decoded = last;
        try {
          decoded = decodeURIComponent(last);
        } catch {
          /* bozuk yüzde kodlaması: ham ad kullanılır */
        }
        return decoded.slice(0, 120);
      })();
      const name = `${base}${base.toLowerCase().endsWith(`.${extension}`) ? "" : `.${extension}`}`;
      lastCursorDownload = {
        name,
        dataUrl: `data:${mime};base64,${bytes.toString("base64")}`,
        source: finalUrl.toString(),
        auto: true,
      };
      emit("cursor-download", lastCursorDownload);
      notify({ stage: "done", name });
      return { ok: true, name };
    } catch (error) {
      const message = String(error?.message || error || "İmleç indirilemedi");
      notify({ stage: "error", message });
      return { ok: false, error: message };
    }
  }


const COMMANDS = {
  /* ---- onaylı P2P: sabit Downloads, pencereye bağlı tek kullanımlık yetki ---- */
  p2p_download_begin: async (event, args) => p2pDownloads.begin(requireP2PWindow(event), args),
  p2p_download_write: async (event, args) => p2pDownloads.write(requireP2PWindow(event), args),
  p2p_download_finish: async (event, args) => p2pDownloads.finish(requireP2PWindow(event), args),
  p2p_download_abort: async (event, args) => p2pDownloads.abort(requireP2PWindow(event), args),

  /* ---- güncellemeler: yalnızca arayüzün ana çerçevesi ---- */
  update_check: async (event, args) => {
    const owner = requireUpdateWindow(event);
    return { ...await updater.check(Boolean(args?.force)), primary: owner.label === MAIN_LABEL };
  },
  update_download: async (event, args) => {
    const owner = requireUpdateWindow(event);
    return updater.download(args?.assetId, (progress) => emit("update-progress", progress, owner.label));
  },
  update_open: async (event) => {
    requireUpdateWindow(event);
    return updater.open();
  },

  /* ---- sekmeler ---- */
  tab_context_menu: async (event, args) => {
    const entry = requireUpdateWindow(event);
    const state = args?.state || {};
    return new Promise((resolve) => {
      let selection = null;
      const menu = Menu.buildFromTemplate(buildTabMenu({
        pinned: Boolean(state.pinned), muted: Boolean(state.muted), canMute: Boolean(state.canMute),
        hasOther: Boolean(state.hasOther), hasRight: Boolean(state.hasRight), canCloseOthers: Boolean(state.canCloseOthers),
        canDetach: Boolean(state.canDetach), canSave: Boolean(state.canSave), canReopen: Boolean(state.canReopen),
      }, (action) => { selection = action; }));
      menu.popup({ window: entry.win, x: Math.max(0, Math.round(Number(args?.x) || 0)),
        y: Math.max(0, Math.round(Number(args?.y) || 0)), callback: () => resolve(selection) });
    });
  },
  tab_set_muted: async (event, args) => {
    const entry = requireUpdateWindow(event);
    entry.tabs.setMuted(String(args?.label || ""), Boolean(args?.muted));
    return null;
  },
  tab_sync: async (event, args) => {
    requireTabs(event).sync(args?.request || {});
    cursorAnimator.sync();
    return null;
  },
  tab_close: async (event, args) => {
    requireTabs(event).close(String(args?.label || ""));
    return null;
  },
  /**
   * Ortak Tarayıcı Oturumu: oda sahibinin aktif sekmesinden **tek kare**.
   *
   * Kare `capturePage()` ile üretilir; ekran izni gerekmez (ekransız sanal
   * makinede de çalışır) ve WebRTC veri kanalından JPEG olarak gider.
   */
  tab_frame: async (event, args) => {
    const label = String(args?.label || "");
    if (!label) return null;
    return requireTabs(event).frame(label, {
      maxWidth: Number(args?.maxWidth) || 960,
      quality: Number(args?.quality) || 55,
    });
  },
  tab_reload: async (event, args) => {
    // `hard: true` → Ctrl+Shift+R (önbelleği atla). Etiket boş/eskimiş olsa
    // bile **aktif** `WebContentsView` yenilenir: yenileme sessizce düşmez.
    const label = String(args?.label || "");
    return requireTabs(event).reload(label, args?.hard === true);
  },
  tabs_close_all: async (event) => {
    requireTabs(event).closeAll();
    return null;
  },
  tab_history: async (event, args) => requireTabs(event).history(String(args?.label || ""), args?.direction),
  tab_hibernate: async (event, args) => requireTabs(event).hibernate(String(args?.label || "")),

  /* ---- pencereler ---- */
  window_boot: async (event) => {
    const entry = requireWindow(event);
    return {
      label: entry.label,
      initialUrl: entry.bootUrl || null,
      detached: entry.label !== MAIN_LABEL,
      private: Boolean(entry.private),
      torWindow: Boolean(entry.torWindow),
      torPort: entry.torStatus?.port ?? null,
      torActive: Boolean(entry.torStatus?.active),
    };
  },
  window_report_tabs: async (event, args) => {
    const entry = requireWindow(event);
    entry.urls = Array.isArray(args?.urls) ? args.urls.slice(0, 200) : [];
    return null;
  },
  window_detach: async (event, args) => {
    const label = nextLabel();
    createWindow({ label, bootUrl: String(args?.url || "") });
    return label;
  },
  window_new: async (_event, args) => {
    const label = windows.has(MAIN_LABEL) ? nextLabel() : MAIN_LABEL;
    if (args?.tor) {
      // Brave tarzı izole Tor penceresi: port **pencere açılmadan** bulunur,
      // böylece ilk gezinme bile proxy'siz başlamaz. Tor yoksa pencere yine
      // açılır ve yeni sekmede "⬇ Tor İndir" gösterilir.
      const port = await detectPort({ envPort: process.env.CN_TOR_SOCKS }).catch(() => null);
      createWindow({ label, private: true, torWindow: true, torPort: port });
      return label;
    }
    createWindow({ label, private: Boolean(args?.private) });
    return label;
  },
  window_list: async () => [...windows.keys()],
  window_merge_all: async (event) => {
    const buyer = requireWindow(event);
    const urls = [];
    for (const entry of [...windows.values()]) {
      if (entry === buyer) continue;
      urls.push(...entry.urls);
      entry.win.close();
    }
    emit("merge-tabs", { urls }, buyer.label);
    return urls;
  },
  /**
   * Sekme başına gerçek bellek/ses ölçümü (hover kartı).
   *
   * `app.getAppMetrics()` süreç çalışma kümelerini verir; sekme yöneticisi
   * her `WebContents` için `getProcessMemoryInfo()` sonucunu ekler.
   */
  tab_metrics: async (event, args) => {
    const tabs = requireTabs(event);
    // 📊 Sekme Durumu paneli etiketsiz çağırır ve tüm sekmeleri tek IPC'de
    // alır; kart kaldırıldığından tek tek hover ölçümü yok.
    const label = typeof args?.label === "string" && args.label ? args.label : null;
    return tabs.metrics(() => tabMetrics.processIndex(app.getAppMetrics()), label);
  },
  /**
   * İmleç galerisini uygulama içi yeni sekmede açar. Harici tarayıcı
   * kullanılmaz: indirme olayı aynı oturumda yakalanır ve tek tıkla uygulanır.
   */
  cursor_store: async (event, args) => {
    const entry = requireWindow(event);
    let url;
    try {
      url = new URL(String(args?.url || "https://www.cursors-4u.com/"));
    } catch {
      return null;
    }
    if (!/^https?:$/.test(url.protocol)) return null;
    createNativeTab(entry, url.toString(), true);
    return url.toString();
  },
  /** Son indirilen imleç (arayüz kaçırdıysa yedek yol). */
  cursor_download_last: async () => lastCursorDownload,
  /**
   * Seçili imleci **açık web sayfalarına** uygular.
   *
   * `insertCSS(..., { cssOrigin: "user" })` kullanılır: sayfanın CSP'si aşılmaz,
   * `user` kaynağı sayfanın `!important` kurallarını geçer. `css === null` tüm
   * eklenen imleç stillerini kaldırır. Yalnız gerçek web sekmeleri etkilenir;
   * kasa (`vault:`) ve uzantı sayfaları kapsam dışıdır.
   */
  page_cursor: async (event, args) => {
    requireWindow(event);
    const css = args?.css;
    if (css !== null && css !== undefined && (typeof css !== "string" || css.length > 1_500_000)) {
      throw new Error("Geçersiz imleç CSS'i");
    }
    const rule = cursorRoleRules(args?.roles) || (css
      ? `html, body, *, a, button, input, textarea, select, [role="button"] { cursor: ${css} !important; }`
      : null);
    const singleCursor = extractGlobalCursor(css, args?.roles);
    const version = cursorAnimator.configure(args?.roles, args?.animations, singleCursor);
    let applied = 0;
    for (const entry of windows.values()) {
      if (entry.private) continue;
      for (const label of entry.tabs.labels()) {
        const page = entry.tabs.webContentsOf(label);
        if (page && !page.isDestroyed() && await cursorAnimator.applyStatic(page, rule, version)) applied++;
      }
    }
    cursorAnimator.finish(version);
    return applied;
  },
  /**
   * Native hover kartı: ayrı şeffaf pencere. Sayfanın `WebContentsView`'i
   * görünür kalır (`setVisible(false)` yok).
   */
  tab_card_show: async (event, args) => {
    const entry = requireWindow(event);
    return paintTabCard({
      entry,
      x: Number(args?.x) || 0,
      y: Number(args?.y) || 0,
      data: args?.data && typeof args.data === "object" ? args.data : {},
    });
  },
  tab_card_hide: async () => {
    hideTabCard();
    return true;
  },
  /**
   * Sürüklenip bırakılan sekmeyi hedef pencereye taşır.
   *
   * Bırakma noktası **ekran koordinatına** çevrilir (kabuk istemci koordinatı
   * gönderir). Nokta başka bir pencerenin içindeyse o pencereye `attach-tab`
   * olayı gider; değilse Chrome gibi **yeni bağımsız pencere** açılır.
   */
  window_tab_drop: async (event, args) => {
    const source = requireWindow(event);
    const url = String(args?.url || "");
    if (!/^(?:https?|vault|cracknostu|chrome-extension):\/\//i.test(url)) {
      return { ok: false, attached: false, detached: false, reason: "invalid-url" };
    }
    const bounds = source.win.getContentBounds();
    const x = Math.round(bounds.x + (Number(args?.clientX) || 0));
    const y = Math.round(bounds.y + (Number(args?.clientY) || 0));
    const title = String(args?.title || "");

    for (const entry of windows.values()) {
      if (entry === source || entry.win.isDestroyed()) continue;
      const box = entry.win.getContentBounds();
      if (x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height) {
        emit("attach-tab", { url, title, source: source.label }, entry.label);
        // Pencere odağı çalınmaz: kullanıcı sürükleyip bıraktığı pencerede
        // kalmaya devam eder (arka planda pencere öne alınmaz).
        return { ok: true, attached: true, detached: false, target: entry.label };
      }
    }

    const label = nextLabel();
    createWindow({ label, bootUrl: url });
    const entry = windows.get(label);
    if (entry && !entry.win.isDestroyed()) {
      try {
        entry.win.setPosition(Math.round(x - 90), Math.round(y - 42));
      } catch {
        /* konum desteklenmiyorsa varsayılan kalır */
      }
    }
    return { ok: true, attached: false, detached: true, target: label };
  },
  /* ---- Tor ---- */
  tor_status: async () => tor.snapshot(),
  tor_start: async () => tor.start(),
  tor_stop: async () => tor.stop(),
  tor_download: async () => {
    await shell.openExternal(DOWNLOAD_TR);
    return true;
  },
  /* ---- yt-dlp ---- */
  ytdlp_status: async () => ytdlpEngine().status(),
  ytdlp_cancel: async (_event, args) => ytdlpEngine().cancel(String(args?.id || "")),
  /** Tor penceresi açıkken Tor sonradan başlatılırsa proxy'yi bağlar. */
  window_tor_connect: async (event) => {
    const entry = requireWindow(event);
    if (!entry?.torWindow) return null;
    const port = await detectPort({ envPort: process.env.CN_TOR_SOCKS }).catch(() => null);
    if (port) {
      await entry.session.setProxy(proxyFor(port)).catch(() => {});
      entry.torPort = port;
      entry.torStatus = {
        status: "active",
        active: true,
        port,
        message: `✓ Tor Ağına Bağlandı · SOCKS5 127.0.0.1:${port}`,
        downloadUrl: DOWNLOAD_URL,
      };
    } else {
      // Tor yok/koptu: proxy'yi kaldırma; erişilemeyen SOCKS5'e kilitle.
      await entry.session.setProxy(blockedProxy()).catch(() => {});
      entry.torPort = null;
      entry.torStatus = {
        status: "missing",
        active: false,
        port: null,
        message: "Tor bağlantısı bulunamadı — IP sızıntısını önlemek için trafik durduruldu",
        downloadUrl: DOWNLOAD_URL,
      };
    }
    emit("window-tor-status", entry.torStatus, entry.label);
    return entry.torStatus;
  },
  window_fullscreen: async (event, args) => {
    const entry = requireWindow(event);
    const on = Boolean(args?.on);
    entry.win.setFullScreen(on);
    return on;
  },

  /* ---- mühür (AES-256-GCM) ---- */
  seal_status: async () => seal.status(),
  seal_self_test: async () => seal.selfTest(),
  seal_put: async (_event, args) => seal.put(String(args?.collection || ""), String(args?.data || "")),
  seal_list: async (_event, args) => seal.list(String(args?.collection || "")),
  seal_delete: async (_event, args) => {
    const collection = String(args?.collection || "");
    const code = String(args?.code || "");
    const result = seal.remove(collection, code);
    if (collection === "downloads") recentDownloads.forget(code);
    return result;
  },
  seal_clear: async (_event, args) => {
    const collection = String(args?.collection || "");
    const result = seal.clear(collection);
    if (collection === "downloads") recentDownloads.clear();
    return result;
  },
  cursor_download_package: async (event, args) => { requireUpdateWindow(event); return require("./lib/cursor-download.cjs").downloadCursor(String(args?.url || "")); },
  cursor_unpack_zip: async (event, args) => { requireUpdateWindow(event); return unpackCursorZip(args?.base64); },
  converter_choose_media: async (event) => converter.chooseInput(requireUpdateWindow(event)),
  converter_ffmpeg_status: async (event) => converter.ffmpegStatus(requireUpdateWindow(event)),
  converter_choose_ffmpeg: async (event) => converter.chooseFfmpeg(requireUpdateWindow(event)),
  converter_open_ffmpeg: async (event) => { requireUpdateWindow(event); return converter.openFfmpeg(); },
  converter_save: async (event, args) => { requireUpdateWindow(event); return converter.saveData(args?.name, String(args?.ext || ""), args?.base64); },
  converter_zip_data: async (event, args) => { requireUpdateWindow(event); return converter.zipData(args?.name, args?.base64); },
  converter_zip_selected: async (event, args) => converter.zipSelected(requireUpdateWindow(event), String(args?.id || "")),
  converter_zip_choose: async (event) => converter.zipChoose(requireUpdateWindow(event)),
  converter_extract: async (event, args) => { requireUpdateWindow(event); return converter.extract(args?.name, args?.base64); },
  converter_extract_selected: async (event, args) => converter.extractSelected(requireUpdateWindow(event), String(args?.id || "")),
  converter_pdf: async (event, args) => { requireUpdateWindow(event); return converter.pdf(args?.name, args?.html); },
  converter_transcode: async (event, args) => converter.transcode(requireUpdateWindow(event), String(args?.id || ""), String(args?.ext || ""), args?.bitrate === undefined ? 192 : Number(args.bitrate)),
  media_controls_list: async (event) => mediaControls.scan(requireUpdateWindow(event)),
  media_controls_action: async (event, args) => mediaControls.control(requireUpdateWindow(event), args?.id, args?.action),
  recent_downloads: async (event) => requireUpdateWindow(event).private ? [] : recentDownloads.list(),
  reveal_download: async (event, args) => !requireUpdateWindow(event).private && recentDownloads.open(String(args?.id || "")),
  seal_master_set: async (_event, args) => seal.masterSet(String(args?.password || "")),
  seal_master_unlock: async (_event, args) => seal.masterUnlock(String(args?.password || "")),
  seal_master_clear: async (_event, args) => seal.masterClear(String(args?.password || "")),
  seal_lock: async () => seal.lock(),
  doh_probe: async (_event, args) => dohProbe(args),

  /* ---- çevrimdışı kasa ---- */
  vault_save: async (event, args) => vaultSave(event, String(args?.label || "")),
  vault_list: async () => vault.list(),
  vault_delete: async (_event, args) => {
    vault.remove(String(args?.id || ""));
    return null;
  },
  vault_page_url: async (_event, args) => vault.pageUrl(String(args?.id || "")),

  /* ---- kalkan ---- */
  shield_status: async (event, args) => {
    const label = String(args?.label || "");
    const wc = requireTabs(event).webContentsOf(label);
    const native = networkShield.snapshot(wc);
    const page = await evalJson(label, "window.__cnShield ? window.__cnShield.snapshot() : 'null'", 1200);
    const cosmetic = Number(page?.cosmetic) || 0;
    return { ...native, total: native.total + cosmetic, byCategory: { ...native.byCategory, reklam: (native.byCategory.reklam || 0) + cosmetic } };
  },
  shield_global_set: async (event, args) => {
    requireWindow(event);
    const enabled = Boolean(args?.enabled);
    if (enabled === networkShield.isEnabled()) return enabled;
    networkShield.setEnabled(enabled);
    await sharedAdblock?.setEnabled(enabled);
    for (const entry of windows.values()) for (const label of entry.tabs.labels()) {
      const wc = entry.tabs.webContentsOf(label);
      if (wc && !wc.isDestroyed()) wc.reload(); // removes previously injected user CSS and scriptlets
    }
    return enabled;
  },
  shield_toggle: async (event, args) => {
    const label = String(args?.label || "");
    const enabled = Boolean(args?.enabled);
    const entry = requireWindow(event);
    const target = entry.tabs.webContentsOf(label);
    networkShield.setPaused(target, !enabled);
    // Existing documents may already contain Ghostery user-origin CSS. Reload
    // other open tabs for this site; the UI reloads the selected tab itself.
    const host = (() => { try { return new URL(target.getURL()).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; } })();
    if (host) for (const owner of windows.values()) for (const otherLabel of owner.tabs.labels()) {
      const other = owner.tabs.webContentsOf(otherLabel);
      if (!other || other === target || other.isDestroyed()) continue;
      let otherHost = ""; try { otherHost = new URL(other.getURL()).hostname.toLowerCase().replace(/^www\./, ""); } catch { /* not a web page */ }
      if (host === otherHost) other.reload();
    }
    // Enabling a site while the full preset is loading waits for its preload
    // and IPC handlers before the caller reloads; other sites remain enabled.
    if (enabled && entry.session === sharedSessionRef) await sharedAdblock?.start();
    await evaluate(label, `window.__cnShield && window.__cnShield.setPaused(${!enabled});`, 1200);
    return COMMANDS.shield_status(event, args);
  },

  /* ---- zapper ---- */
  zapper_arm: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const rules = zapper.rules(site);
    const selectors = JSON.stringify(rules.map((rule) => rule.selector));
    await evaluate(label, `window.__cnZapper && window.__cnZapper.apply(${selectors}); window.__cnZapper && window.__cnZapper.arm()`, 1500);
    return { armed: true, site, rules, saved: [] };
  },
  zapper_disarm: async (event, args) => {
    await evaluate(String(args?.label || ""), "window.__cnZapper && window.__cnZapper.disarm()", 1000);
    return null;
  },
  zapper_poll: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const status = await evalJson(label, "window.__cnZapper ? window.__cnZapper.status() : 'null'", 900);
    const picks = status && Array.isArray(status.picks) ? status.picks : [];
    const recorded = site ? zapper.record(site, picks) : { rules: [], saved: [] };
    if (recorded.saved.length) await evaluate(label, "window.__cnZapper && window.__cnZapper.drain()", 900);
    return {
      armed: Boolean(status?.armed),
      site,
      rules: recorded.rules,
      saved: recorded.saved,
    };
  },
  zapper_rules: async (_event, args) => zapper.rules(String(args?.site || "")),
  zapper_clear: async (_event, args) => zapper.clear(String(args?.site || "")),
  zapper_forget: async (_event, args) => {
    zapper.forget(String(args?.site || ""), String(args?.selector || ""));
    return null;
  },

  /* ---- Canlı Web Stüdyosu ---- */
  editor_open: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const stored = editor.entry(site);
    const doc = stored && editor.isValidDoc(stored.doc, stored.changes) ? stored.doc : "null";
    await evaluate(label, `window.__cnEditor && window.__cnEditor.open(${doc});`, 1500);
    return statusFor(site);
  },
  editor_close: async (_event, args) => {
    await evaluate(String(args?.label || ""), "window.__cnEditor && window.__cnEditor.close();", 1000);
    return null;
  },
  editor_status: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const page = await evalJson(label, "window.__cnEditor ? window.__cnEditor.status() : 'null'", 900);
    return statusFor(site, page || {});
  },
  editor_save: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const exported = await evaluate(label, "window.__cnEditor ? window.__cnEditor.export() : 'null'", 4000);
    const text = typeof exported === "string" ? exported : "null";
    const changes = editor.countChanges(text);

    if (!editor.isValidDoc(text, changes)) {
      if (changes === 0) {
        editor.remove(site);
        await evaluate(label, "window.__cnEditor && window.__cnEditor.ack('save');", 800);
        return { ...statusFor(site), message: "Değişiklik yok; kayıt temizlendi" };
      }
      throw new Error("Düzenleme belgesi geçersiz");
    }

    editor.put(site, {
      url: requireTabs(event).currentUrl(label),
      savedAt: util.nowIso(),
      changes,
      doc: text,
    });
    await evaluate(label, "window.__cnEditor && window.__cnEditor.ack('save');", 800);
    return { ...statusFor(site, { changes }), message: `${changes} değişiklik kaydedildi` };
  },
  editor_reset: async (event, args) => {
    const label = String(args?.label || "");
    const site = util.siteOf(requireTabs(event).currentUrl(label));
    const removed = editor.remove(site);
    await evaluate(label, "window.__cnEditor && window.__cnEditor.revert();", 1200);
    return {
      ...statusFor(site),
      message: removed ? "Sayfa orijinaline döndürüldü" : "Zaten değişiklik yok",
    };
  },
  editor_sites: async () => editor.list(),
  editor_forget: async (_event, args) => editor.remove(String(args?.site || "")),

  /* ---- temiz okuma / PDF ---- */
  reader_extract: async (_event, args) => {
    const label = String(args?.label || "");
    const value = await evalJson(label, "window.__cnReader ? window.__cnReader.extract() : 'null'", 4000);
    if (!value || typeof value !== "object") throw new Error("Sayfa içeriği okunamadı");
    if (value.ok === false) throw new Error("Bu sayfada okunacak bir metin bulunamadı");
    return value;
  },
  pdf_save: async (_event, args) => pdfSave(args),

  /* ---- sayfa araçları ---- */
  page_find: async (event, args) =>
    requireTabs(event).find(String(args?.label || ""), String(args?.query || "")),
  page_find_step: async (event, args) =>
    requireTabs(event).findStep(String(args?.label || ""), Boolean(args?.backward)),
  page_find_stop: async (event, args) => {
    requireTabs(event).findStop(String(args?.label || ""));
    return null;
  },
  page_zoom: async (event, args) =>
    requireTabs(event).zoom(String(args?.label || ""), Number(args?.scale)),
  app_quit: async () => {
    quitting = true;
    app.quit();
    return null;
  },
  browser_data_clear: async (event) => {
    const entry = requireWindow(event);
    await entry.session.clearStorageData();
    await entry.session.clearCache();
    return entry.tabs.labels().length + 1;
  },

  /* ---- eklentiler ---- */
  extensions_list: async () => extensions.list(),
  extensions_toggle: async (_event, args) => extensions.toggle(String(args?.id || ""), Boolean(args?.enabled)),
  extensions_add: async (_event, args) =>
    extensions.add({
      name: String(args?.name || ""),
      matches: Array.isArray(args?.matches) ? args.matches : [],
      code: String(args?.code || ""),
      origin: String(args?.origin || ""),
    }),
  extensions_remove: async (_event, args) => extensions.remove(String(args?.id || "")),
  extensions_apply: async (event, args) => {
    const label = String(args?.label || "");
    await requireTabs(event).applyExtensions(label, String(args?.url || ""));
    return null;
  },
  /* ---- Chrome Web Store uzantıları (.crx) ---- */
  crx_list: async () => crxListUi(),
  crx_install: async (event, args) => {
    const id = extensionIdFromUrl(String(args?.url || "")) || String(args?.id || "");
    return installCrxFromStore(id, (progress) => event.sender.send("cn:crx-progress", progress));
  },
  crx_install_file: async (event) => {
    const picked = await dialog.showOpenDialog(activeWindow(), {
      title: "Uzantı paketi seç (.crx)",
      properties: ["openFile"],
      filters: [{ name: "Chrome uzantısı", extensions: ["crx", "zip"] }],
    });
    if (picked.canceled || !picked.filePaths.length) return crxListUi();
    const record = crxStore.installFromFile(picked.filePaths[0]);
    await loadChromeExtension(record.id, record.path);
    event.sender.send("cn:crx-progress", { id: record.id, stage: "done", label: `${record.name} kuruldu` });
    return crxListUi();
  },
  crx_install_folder: async (event) => {
    const picked = await dialog.showOpenDialog(activeWindow(), {
      title: "Açılmış uzantı klasörünü seç",
      properties: ["openDirectory"],
    });
    if (picked.canceled || !picked.filePaths.length) return crxListUi();
    const record = crxStore.installFromFolder(picked.filePaths[0]);
    await loadChromeExtension(record.id, record.path);
    event.sender.send("cn:crx-progress", { id: record.id, stage: "done", label: `${record.name} kuruldu` });
    return crxListUi();
  },
  crx_remove: async (_event, args) => {
    const id = String(args?.id || "");
    unloadChromeExtension(id);
    crxStore.remove(id);
    return crxListUi();
  },
  crx_toggle: async (_event, args) => {
    const id = String(args?.id || "");
    const enabled = Boolean(args?.enabled);
    const record = crxStore.toggle(id, enabled);
    if (enabled) {
      extensionHealth.delete(id);
      await loadChromeExtension(record.id, record.path);
    } else {
      unloadChromeExtension(id);
    }
    return crxListUi();
  },
  /** Uzantıyı kaldırmadan yeniden yükler (geliştirme/onarım). */
  crx_reload: async (_event, args) => {
    const id = String(args?.id || "");
    const item = crxStore.record(id);
    if (!item) throw new Error("Uzantı bulunamadı");
    unloadChromeExtension(id);
    extensionHealth.delete(id);
    await loadChromeExtension(item.id, item.path);
    emit("crx-changed", { id });
    return crxListUi();
  },
  /** `options_page` / `options_ui.page` adresini yeni sekmede açar. */
  crx_options: async (_event, args) => openExtensionOptions(String(args?.id || "")),
  crx_pin: async (_event, args) => {
    crxStore.pin(String(args?.id || ""), Boolean(args?.pinned));
    return crxListUi();
  },
  crx_access: async (_event, args) => {
    crxStore.setAccess(String(args?.id || ""), String(args?.access || "full"));
    return crxListUi();
  },
  crx_popup: async (_event, args) => {
    const id = String(args?.id || "");
    // `anchor`: araç çubuğundaki ikonun pencere içi CSS piksel dikdörtgeni.
    const anchor = args?.anchor && typeof args.anchor === "object" ? args.anchor : null;
    // Popup → yan panel → `onClicked`: üçü de tek yoldan çözülür.
    const result = await clickExtensionAction(id, anchor);
    if (result.kind === "none") throw new Error("Uzantı bulunamadı");
    return result.url;
  },
  crx_click: async (_event, args) => {
    const id = String(args?.id || "");
    const anchor = args?.anchor && typeof args.anchor === "object" ? args.anchor : null;
    return await clickExtensionAction(id, anchor);
  },
  /** Yan paneli açar/kapatır; adresi döner (`crx_side_panel`). */
  crx_side_panel: async (_event, args) => {
    const id = String(args?.id || "");
    const existing = sidePanels.get(id);
    if (existing && !existing.isDestroyed()) {
      closeSidePanel(id);
      return null;
    }
    const url = crxStore.sidePanelUrl(id);
    if (!url) return null;
    openSidePanel(id, url);
    return url;
  },
  crx_side_panel_close: async () => {
    closeAllSidePanels();
    return true;
  },
  /** Açık popup'ları kapatır (pencere taşınınca/sekme değişince). */
  crx_popup_close: async () => {
    closeExtensionPopups();
    return true;
  },
  crx_url_for: async (_event, args) => crxUrlFor(String(args?.id || "")),

  extensions_fetch: async (_event, args) => extensionsFetch(args),
  extensions_search: async (_event, args) => extensionsSearch(args),

  /* ---- turbo / kurtarma ---- */
  turbo_settings: async () => turbo.settings(),
  turbo_save_settings: async (event, args) => {
    const saved = turbo.saveSettings(args?.settings);
    await requireTabs(event).broadcastTurbo(saved);
    return saved;
  },
  turbo_apply: async (event) => {
    await requireTabs(event).broadcastTurbo(turbo.settings());
    return null;
  },
  turbo_stats: async (_event, args) => {
    const stats = await evalJson(String(args?.label || ""), "window.__cnTurbo ? window.__cnTurbo.snapshot() : 'null'", 900);
    return stats && typeof stats === "object" ? stats : {};
  },
  turbo_clear_cache: async (_event, args) => {
    const value = await evalJson(String(args?.label || ""), "window.__cnTurbo ? String(window.__cnTurbo.clearCache()) : '0'", 1500);
    return Number.parseInt(String(value ?? "0"), 10) || 0;
  },
  turbo_text_mode: async (_event, args) => {
    const value = await evalJson(String(args?.label || ""), "window.__cnTurbo ? String(window.__cnTurbo.textMode()) : 'false'", 2500);
    return String(value ?? "false").trim() === "true";
  },
  turbo_recover: async (_event, args) => turboRecover(args),
  turbo_probe: async (_event, args) => probe(String(args?.url || "")),
  turbo_recover_open: async (event, args) => {
    const label = String(args?.label || "");
    const url = String(args?.url || "");
    const option = String(args?.option || "retry");

    let target = url;
    if (option === "vault") {
      const id = vault.idForUrl(url);
      if (!id) throw new Error("Bu site için kasa kaydı yok");
      target = vault.pageUrl(id);
    } else if (option === "archive") {
      const archive = turbo.archiveUrl(url);
      if (!archive) throw new Error("Arşiv adresi oluşturulamadı");
      target = archive;
    }

    const tabs = requireTabs(event);
    const webContents = tabs.webContentsOf(label);
    if (!webContents) throw new Error("Sekme bulunamadı");
    await webContents.loadURL(target);
    return target;
  },
  turbo_retry_start: async (_event, args) => Boolean(args?.label && args?.url),
  turbo_retry_stop: async () => null,

  /* ---- ortak oturum ---- */
  co_cursor_read: async (event, args) => {
    const label = String(args?.label || "");
    if (!requireTabs(event).has(label)) return null;
    return evalJson(label, "window.__cnCursors?.position?.() ?? null", 600);
  },
  co_cursor_push: async (_event, args) => {
    const labels = Array.isArray(args?.labels) ? args.labels.slice(0, 8) : [];
    const payload = JSON.stringify(sanitizeCursors(args?.cursors));
    let pushed = 0;
    for (const label of labels) {
      const result = await evaluate(label, `window.__cnCursors&&window.__cnCursors.bulk(${payload})`, 800);
      if (result !== null) pushed += 1;
    }
    return pushed;
  },
  co_cursor_clear: async (_event, args) => {
    const labels = Array.isArray(args?.labels) ? args.labels : [];
    for (const label of labels) {
      await evaluate(label, "window.__cnCursors&&window.__cnCursors.clear()", 600);
    }
    return null;
  },
  co_page_action: async (_event, args) => {
    const kind = sanitizeAction(String(args?.action || ""));
    if (!kind) return false;
    const x = Math.min(1, Math.max(0, Number(args?.x) || 0));
    const y = Math.min(1, Math.max(0, Number(args?.y) || 0));
    const dy = Math.min(4000, Math.max(-4000, Number(args?.dy) || 0));
    const result = await evaluate(
      String(args?.label || ""),
      `window.__cnCursors&&window.__cnCursors.action('${kind}',${x},${y},${dy})`,
      800,
    );
    return result !== null;
  },

  /* ---- arka plan dosyası ---- */
  background_asset_allow: async (_event, args) => {
    const clean = String(args?.path || "").trim();
    if (!clean) throw new Error("Dosya yolu boş");
    const extension = clean.split(".").pop()?.toLowerCase() || "";
    const allowed = ["mp4", "webm", "ogv", "ogg", "mov", "m4v", "mkv", "gif", "png", "jpg", "jpeg", "webp", "avif"];
    if (!allowed.includes(extension)) {
      throw new Error("Yalnızca video, GIF veya fotoğraf dosyaları arka plan olabilir");
    }
    let stat;
    try {
      stat = await fs.promises.stat(clean);
    } catch {
      throw new Error("Dosya bulunamadı ya da erişilemiyor");
    }
    if (!stat.isFile()) throw new Error("Seçilen yol bir dosya değil");

    allowedAssets.add(clean);
    return clean;
  },

  background_import: async (event, args) => {
    requireWindow(event);
    const target = await importBackground(String(args?.path || ""), path.join(dataDir(), "backgrounds"));
    allowedAssets.add(target);
    return target;
  },

  /* ---- RAM modu ---- */
  memory_mode: async () => memoryStatus(),
  memory_set: async (_event, args) => setMemoryMode(args?.mode),
};

/**
 * İmleç galerisi köprüsü. `cn:apply-cursor` yalnız sekme ön yüklemesinden
 * gelir; alan adı, boyut ve tür doğrulaması `applyCursorFromSite` içindedir.
 */
ipcMain.handle("cn:apply-cursor", async (event, args) => applyCursorFromSite(event, args));

/* ------------------------------------------------------------------ */
/* Komut yardımcıları                                                  */
/* ------------------------------------------------------------------ */

/** `webContents` kapanınca dinleyicileri de düşürür (bellek sızıntısı yok). */
function forgetListeners(webContents) {
  for (const [id, listener] of listeners.entries()) {
    if (listener.webContents === webContents) listeners.delete(id);
  }
}

function statusFor(site, page = {}) {
  const stored = editor.entry(site);
  return {
    active: Boolean(page.active),
    site,
    saved: Boolean(stored),
    savedAt: stored?.savedAt || "",
    changes: Number(page.changes) || 0,
    saveRequested: Boolean(page.saveRequested),
    resetRequested: Boolean(page.resetRequested),
    message: "",
  };
}

async function dohProbe(args) {
  const endpoint = String(args?.server || "").trim();
  const host = String(args?.host || "").trim() || "example.com";

  if (!endpoint) {
    return {
      ok: false,
      status: 0,
      ms: 0,
      endpoint,
      message: "Sistem varsayılanı seçili — uygulama düzeyinde sonda yok",
    };
  }

  if (!endpoint.startsWith("https://")) {
    return { ok: false, status: 0, ms: 0, endpoint, message: "Sonda adresi https:// ile başlamalı" };
  }

  const url = `${endpoint}${endpoint.includes("?") ? "&" : "?"}name=${encodeURIComponent(host)}&type=A`;
  const started = Date.now();

  try {
    const response = await net.fetch(url, {
      headers: { accept: "application/dns-json" },
      bypassCustomProtocolHandlers: true,
    });
    const ms = Date.now() - started;
    return {
      ok: response.ok,
      status: response.status,
      ms,
      endpoint,
      message: response.ok ? `${host} için yanıt alındı (${ms} ms)` : `Sunucu ${response.status} döndürdü`,
    };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      endpoint,
      message: `Sonda başarısız: ${error && error.message ? error.message : error}`,
    };
  }
}

async function pdfSave(args) {
  const filename = util.isSafeFile(String(args?.filename || ""))
    ? String(args.filename)
    : `cracknostu-${Date.now()}.pdf`;

  const bytes = Buffer.from(String(args?.data || ""), "base64");
  if (!bytes.length) throw new Error("PDF verisi boş");

  const target = path.join(app.getPath("downloads"), filename);
  fs.writeFileSync(target, bytes);
  return target;
}

async function extensionsFetch(args) {
  const url = String(args?.url || "").trim();
  if (!url.startsWith("http://") && !url.startsWith("https://")) {
    throw new Error("Adres http(s) olmalı");
  }

  const response = await net.fetch(url, {
    headers: { "user-agent": userAgentForStore() },
    bypassCustomProtocolHandlers: true,
  });
  if (!response.ok) throw new Error(`Sunucu ${response.status} döndürdü`);

  const text = await response.text();
  if (text.length > 4 * 1024 * 1024) throw new Error("Betik fazla büyük");
  return text;
}

async function extensionsSearch(args) {
  const query = String(args?.query || "").trim();
  if (!query) return [];

  const limit = Math.min(20, Math.max(1, Number(args?.limit) || 8));
  const url = `https://greasyfork.org/tr/scripts?q=${encodeURIComponent(query)}&sort=total_installs`;

  const response = await net.fetch(url, {
    headers: { accept: "text/html", "accept-language": "tr", "user-agent": userAgentForStore() },
    bypassCustomProtocolHandlers: true,
  });
  if (!response.ok) throw new Error(`Mağaza ${response.status} döndürdü`);

  const html = await response.text();
  return parseSearch(html, limit);
}

/** Mağaza isteklerinde kullanılan kimlik (güncel Chrome). */
function userAgentForStore() {
  return (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) " +
    "Chrome/131.0.0.0 Safari/537.36"
  );
}

async function turboRecover(args) {
  const url = String(args?.url || "").trim();
  if (!url) throw new Error("Adres boş");

  const id = vault.idForUrl(url);
  const vaultEntry = id ? vault.entry(id) : null;
  const result = await probe(url);

  return {
    url,
    code: failureCode(result),
    vault: vaultEntry ? { id: vaultEntry.id, title: vaultEntry.title, savedAt: vaultEntry.savedAt } : null,
    archiveUrl: turbo.archiveUrl(url),
    probe: result,
  };
}

/* ---- RAM modu ---- */

function memoryStatus() {
  const mode = ram.normalizeMode(util.readJson(ramStorePath, {}).mode ?? "tasarruf");
  const settings = turbo.settings();
  return {
    mode,
    label: ram.LABELS[mode],
    options: ram.modeOptions(),
    sleepAfterMs: settings.sleepAfterMs,
    heapMb: ram.HEAP_MB[mode],
    rendererLimit: ram.RENDERER_LIMIT[mode],
    restartRequired: false,
  };
}

function setMemoryMode(mode) {
  const normalized = ram.normalizeMode(mode);
  const previous = util.readJson(ramStorePath, {});
  util.writeJson(ramStorePath, { ...previous, mode: normalized, updatedAt: util.nowIso() });

  // Uyku eşiği ayarı RAM moduyla birlikte güncellenir: tek doğruluk kaynağı.
  const current = turbo.settings();
  const sleepAfterMs = ram.sleepAfterFor(normalized, current.sleepAfterMs);
  const saved = turbo.saveSettings({ ...current, sleepAfterMs });

  for (const entry of windows.values()) {
    entry.tabs?.broadcastTurbo(saved).catch(() => {});
  }

  return { ...memoryStatus(), restartRequired: ram.normalizeMode(previous.mode ?? "tasarruf") !== normalized };
}

/* ------------------------------------------------------------------ */
/* IPC                                                                 */
/* ------------------------------------------------------------------ */

ipcMain.handle("cn:invoke", async (event, command, args) => {
  try {
    if (command === "plugin:event|listen") {
      const key = Number(args?.handler) || 0;
      addListener(event.sender, String(args?.event || ""), key, args?.target || null);
      return key;
    }

    if (command === "plugin:event|unlisten") {
      removeListener(event.sender, String(args?.event || ""), Number(args?.eventId) || 0);
      return null;
    }

    if (command === "plugin:event|emit" || command === "plugin:event|emit_to") {
      emit(String(args?.event || ""), args?.payload ?? null);
      return null;
    }

    if (command === "plugin:dialog|open") {
      const options = args?.options || {};
      const result = await dialog.showOpenDialog(activeWindow(), {
        title: options.title || "Dosya seç",
        properties: ["openFile"],
        filters: Array.isArray(options.filters) ? options.filters : undefined,
      });
      if (result.canceled || result.filePaths.length === 0) return null;
      return options.multiple ? result.filePaths : result.filePaths[0];
    }

    if (command === "plugin:dialog|save") {
      const options = args?.options || {};
      const result = await dialog.showSaveDialog(activeWindow(), {
        title: options.title || "Kaydet",
        defaultPath: options.defaultPath || undefined,
      });
      return result.canceled ? null : result.filePath;
    }

    if (command === "plugin:app|version") return app.getVersion();

    const handler = COMMANDS[command];
    if (!handler) throw new Error(`Bilinmeyen komut: ${command}`);

    return await handler(event, args || {});
  } catch (error) {
    const message = error && error.message ? error.message : String(error);
    // Tauri komutları `Err(String)` döndürür; arayüz aynı metni görür.
    throw new Error(message);
  }
});

/** Sekme ön yüklemesi için belge başı betik paketi (senkron, hızlı). */
ipcMain.on("cn:tab-bundle", (event, payload) => {
  try {
    const bundle = tabBundleFor(String(payload?.url || ""), { ghosteryManaged: Boolean(sharedSessionRef && event.sender?.session === sharedSessionRef && sharedAdblock?.isFullEnabled()) });
    event.returnValue = { scripts: bundle.scripts, extensions: bundle.extensions };
  } catch {
    event.returnValue = { scripts: [], extensions: [] };
  }
});

/**
 * **Uzantı yan panel isteği.**
 *
 * `chrome.sidePanel` yüzeyi `electron/extension-capture-preload.cjs` içinde
 * tanımlanır; panel sağda canlı açılır. Buraya yalnızca **kurulu uzantı**
 * kökeninden gelen çağrılar kabul edilir; panel yolu (`side_panel.default_path`)
 * ana süreçte manifest'ten çözülür ve panel sağda canlı olarak açılır.
 */
ipcMain.handle("cn:extension-side-panel", async (event, options) => {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Yan panel yalnızca kurulu uzantılardan açılabilir");
  const url = crxStore.sidePanelUrl(extension.id);
  if (!url) return false;
  // Odak/sekme bilgisi verilse de panel tek ve kalıcıdır: yeniden açmak kapatmaz.
  openSidePanel(crxStore.record(extension.id)?.id || extension.id, url, { toggle: options?.toggle === true });
  return true;
});

ipcMain.handle("cn:extension-side-panel-close", async (event) => {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Yan panel yalnızca kurulu uzantılardan kapatılabilir");
  return closeSidePanel(crxStore.record(extension.id)?.id || extension.id);
});

ipcMain.handle("cn:extension-side-panel-options", async (event) => {
  const extension = extensionForEvent(event);
  if (!extension) throw new Error("Yan panel yalnızca kurulu uzantılardan okunabilir");
  const url = crxStore.sidePanelUrl(extension.id);
  if (!url) return { path: "", enabled: false };
  return { path: extensionRelativePath(extension.id, url), enabled: true };
});

/** `chrome.identity.*` — OAuth penceresi ve token önbelleği. */
ipcMain.handle("cn:extension-identity", async (event, action, payload) =>
  handleExtensionIdentity(event, String(action || ""), payload || {}),
);

/** `chrome.bookmarks.*` — mühürlü yer imleri koleksiyonu. */
ipcMain.handle("cn:extension-bookmarks", async (event, action, payload) =>
  handleExtensionBookmarks(event, String(action || ""), payload || {}),
);

/** `chrome.offscreen.*` — gizli uzantı belgesi. */
ipcMain.handle("cn:extension-offscreen", async (event, action, payload) =>
  handleExtensionOffscreen(event, String(action || ""), payload || {}),
);

/**
 * Mağaza sayfasındaki "⚡ Cracknostu'ya İndir" düğmesinden gelen kurulum
 * isteği. Kimlik **iki tarafta da** doğrulanır; sayfa yalnızca tek bir kanal
 * (`cn:crx-install`) açabilir.
 */
ipcMain.on("cn:crx-install", (event, payload) => {
  const id = extensionIdFromUrl(String(payload?.url || "")) || String(payload?.id || "");
  if (!isValidExtensionId(id)) {
    event.sender.send("cn:crx-progress", { id, stage: "error", label: "Geçersiz uzantı kimliği" });
    return;
  }

  const notify = (progress) => {
    if (event.sender.isDestroyed()) return;
    event.sender.send("cn:crx-progress", progress);
  };

  installCrxFromStore(id, notify)
    .then(() => emit("crx-changed", { id }))
    .catch((error) => {
      notify({ id, stage: "error", label: error && error.message ? error.message : String(error) });
    });
});

/**
 * **YouTube indirme isteği** (oynatıcı içi düğme).
 *
 * Yalnızca ana çerçeveden, yalnızca YouTube kökenli sayfalardan kabul edilir.
 * İndirilecek adres **gönderen sekmenin kendi adresidir**; sayfanın verdiği
 * URL yalnızca doğrulama için kullanılır. Böylece uzak sayfa başka bir adresi
 * indirmeye zorlayamaz. İlerleme aynı sekmenin ön yüklemesine gönderilir.
 */
ipcMain.on("cn:ytdlp-download", (event, payload) => {
  const frame = event.senderFrame;
  const senderUrl = String((frame && frame.url) || event.sender.getURL() || "");
  const youtubeUrl = /^https?:\/\/(?:[\w-]+\.)*(?:youtube\.com|youtu\.be)\//i.test(senderUrl);
  if (!frame || frame.parent || !youtubeUrl) return;
  const quality = String(payload?.quality || "");
  if (!["1080", "720", "audio"].includes(quality)) return;
  const id = String(payload?.id || `cn-${Date.now().toString(36)}`).slice(0, 60);
  const notify = (progress) => {
    if (event.sender.isDestroyed()) return;
    event.sender.send("cn:ytdlp-progress", progress);
  };
  ytdlpEngine()
    .download({ url: senderUrl, quality, id }, notify)
    .catch((error) => notify({ id, stage: "error", message: String(error?.message || error) }));
});

/* ------------------------------------------------------------------ */
/* Yaşam döngüsü                                                       */
/* ------------------------------------------------------------------ */

app.whenReady().then(async () => {
  try { webContextMenu = (await import("electron-context-menu")).default; }
  catch (error) { console.warn("Yerel sayfa menüsü yüklenemedi:", error?.message || error); }
  // Canlı filtre listeleri: açılışı **bekletmeden** arka planda güncellenir.
  // İnternet yoksa sessizce mevcut önbellek/yerleşik kurallar kullanılır.
  void filterUpdates
    .refresh({
      fetchImpl: (url, options) =>
        net.fetch(url, { ...options, bypassCustomProtocolHandlers: true }),
    })
    .then((rules) => {
      if (rules) setDynamicRules(rules);
    })
    .catch(() => {
      /* çevrimdışı: yerleşik kurallarla devam */
    });

  const mainSession = sharedTabSession();
  // İmleç galerisinden indirilen .cur/.png/.svg/.gif dosyaları arayüze düşer.
  // (Test koşumundaki sahte oturumlarda `on` bulunmayabilir.)
  if (typeof mainSession.on === "function") {
    mainSession.on("will-download", (_event, item) => {
      recentDownloads.track(item);
      item.once("done", (_doneEvent, state) => {
        if (state === "completed") rememberCursorDownload(item);
      });
    });
  }
  // Uzantı sayfaları/popup'ları ve servis çalışanları hata verirse panele
  // konsol bilgisi olarak yansıtılır.
  app.on("web-contents-created", (_event, contents) => watchExtensionHealth(contents));
  try {
    mainSession.serviceWorkers.on("running-status-changed", ({ runningStatus, versionId }) => {
      if (runningStatus !== "starting") return;
      const worker = mainSession.serviceWorkers.getWorkerFromVersionID(versionId);
      const id = extensionIdFromContentUrl(worker?.scope || "");
      if (!worker || !id) return;
      try {
        worker.on("console-message", (_event, level, message, line, sourceId) => {
          if (!isExtensionRuntimeError(level, message)) return;
          noteExtensionError(
            id,
            `${message}${line ? ` (satır ${line})` : ""}${sourceId ? ` · ${sourceId}` : ""}`,
          );
        });
        worker.on("error", (error) => noteExtensionError(id, `Servis çalışanı: ${error?.message || error}`));
      } catch {
        /* bu Electron sürümü worker konsolunu sunmuyor */
      }
    });
  } catch {
    /* serviceWorkers API yok */
  }
  registerProtocols(mainSession);
  networkShield.install(mainSession);
  sharedAdblock = createAdblock({ session: mainSession, shield: networkShield, cacheDir: app.getPath("userData") });
  void sharedAdblock.start();
  try {
  chromeBridge = createChromeBridge({
    session: mainSession,
    electron: { ipcMain, webContents },
    torSnapshot: () => tor.snapshot(),
    getOffscreenContents: (id) => {
      const document = offscreenDocuments.get(id);
      return document && !document.isDestroyed() ? document.webContents : null;
    },
    torProxy: proxyFor,
    onActionChange: () => emit("crx-changed", {}),
    onOpenPopup: (extension, options) => {
      const record = crxStore.record(extension?.id);
      const store = chromeBridge?.bridge?.ctx?.store;
      const win = Number.isInteger(options?.windowId) ? store?.getWindowById(options.windowId) : store?.getCurrentWindow();
      const tab = win && store?.getActiveTabFromWindow(win);
      const popup = tab && chromeBridge?.bridge?.api?.browserAction?.getPopupUrl(extension.id, tab.id);
      if (!record || !popup || chromeBridge?.extensionFor(popup)?.id !== extension.id) return;
      openExtensionPopup(record.id, popup);
    },
    entries: () => windows.values(),
    trustedUi: (url) => trustedUiUrl(url, pathToFileURL(path.join(ROOT, "dist", "index.html")).href, DEV_URL),
    createTab: async (details, targetSession) => {
      const entry = [...windows.values()].find((item) => item.win.id === details.windowId && item.session === targetSession) ||
        [...windows.values()].find((item) => item.session === targetSession && item.win.isFocused()) ||
        [...windows.values()].find((item) => item.session === targetSession);
      if (!entry) throw new Error("Sekmenin penceresi bulunamadı");
      return createNativeTab(entry, details.url || "about:blank", details.active !== false);
    },
    selectTab: (contents, browserWindow) => {
      const entry = entryForContents(contents) || [...windows.values()].find((item) => item.win === browserWindow);
      const label = entry?.tabs.labelOf(contents);
      if (label) emit("tab-event", { label, kind: "selected", url: contents.getURL(), title: "" }, entry.label);
    },
    removeTab: (contents, browserWindow) => {
      const entry = entryForContents(contents) || [...windows.values()].find((item) => item.win === browserWindow);
      const label = entry?.tabs.labelOf(contents);
      if (label) entry.tabs.close(label);
    },
    createWindow: async (details) => {
      const entry = createWindow();
      const urls = Array.isArray(details.url) ? details.url : [details.url || "about:blank"];
      urls.forEach((url, index) => createNativeTab(entry, url, index === 0));
      return entry.win;
    },
  });
  } catch (error) {
    // Uzantı motoru yüklenemezse tarayıcı çalışmaya devam eder; yalnız
    // Chrome uzantıları devre dışı kalır (sessiz çökme yok).
    console.warn("Chrome uzantı motoru başlatılamadı:", error?.message || error);
    chromeBridge = null;
    // Motor olmasa da `chrome.*` API ön yüklemeleri kayıtlı kalsın: içerik
    // betikleri ve MV3 servis çalışanları çalışmaya devam eder.
    try {
      ensureExtensionPreloads(mainSession);
    } catch {
      /* preload dosyası pakette yoksa yalnız uzantı API'leri devre dışı kalır */
    }
  }

  // Köprü ve worker preload'ları uzantılar yüklenmeden ÖNCE kaydedilir.
  // Uzantılar ilk sekme oluşturulmadan yüklenir: aksi hâlde açılışta geri
  // yüklenen sayfalara content script'ler enjekte edilmezdi.
  for (const record of crxStore.autoLoad()) {
    await loadChromeExtension(record.id, record.path, mainSession).catch(() => {});
  }
  createWindow({ label: MAIN_LABEL });
  app.on("activate", () => {
    if (windows.size === 0) createWindow({ label: MAIN_LABEL });
  });
}).catch((error) => { console.error("Cracknostu başlatılamadı", error); app.quit(); });

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  quitting = true;
  // Devam eden yt-dlp süreçleri kapatılır; yarım dosya bırakılmaz.
  try {
    ytdlp?.cancelAll();
  } catch {
    /* yok sayılır */
  }
  closeAllOffscreenDocuments();
  identityTokenCache.clear();
});

// Popup, arka plan sayfası ve normal sekme aynı gerçek yeni-sekme yolunu kullanır.
app.on("web-contents-created", (_event, contents) => {
  contents.once("destroyed", () => forgetListeners(contents));
  contents.setWindowOpenHandler((details) => openInTab(contents, details));
});

module.exports = { COMMANDS };
