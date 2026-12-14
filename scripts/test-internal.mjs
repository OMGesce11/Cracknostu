/**
 * Dahili sayfalar (`cracknostu://…` / `chrome://…`) + standart kısayollar.
 *
 * Kapsam:
 *  - `src/lib/internal.ts` — adres tablosu, önek çözümleme, öneriler,
 *  - `src/lib/settingsSearch.ts` — 11 kategori / ayar araması / vurgulama,
 *  - `src/lib/shortcuts.ts` ↔ `electron/lib/shortcuts.cjs` — **aynı tablo**,
 *  - `src/lib/version.ts` — sürüm sabiti `package.json` ile aynı,
 *  - `src/components/InternalPages.tsx` — gerçek SSR çıktısı (sidebar, arama,
 *    tam sayfa geçmiş/indirilenler/sürüm ekranları).
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { build } from "esbuild";
import { renderToStaticMarkup } from "react-dom/server";
import React from "react";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

/* ------------------------- TS modüllerini derle ------------------------- */

const entry = path.join(root, "node_modules", ".cache-internal-entry.tsx");
fs.writeFileSync(
  entry,
  [
    'export * from "../src/lib/internal";',
    'export * from "../src/lib/settingsSearch";',
    'export * from "../src/lib/shortcuts";',
    'export * from "../src/lib/version";',
    'export { resolveInput, hintFor } from "../src/lib/smartUrl";',
    'export * from "../src/lib/preferences";',
    'export * from "../src/lib/appearance";',
    'export { InternalPages, SettingsPage, HistoryPage, DownloadsPage, VersionPage, sectionFromAnchor } from "../src/components/InternalPages";',
  ].join("\n"),
);

const bundle = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  loader: { ".png": "dataurl", ".svg": "dataurl" },
  external: ["react", "react-dom", "react/jsx-runtime", "pdfjs-dist/legacy/build/pdf.worker.min.mjs?url"],
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-internal.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const lib = require(moduleFile);

const html = (element) => renderToStaticMarkup(element);
const noop = () => {};
const asyncNoop = async () => null;

/* --------------------------- adres çözümleme --------------------------- */

check(
  "internal: dokuz sayfa tanımlı",
  lib.INTERNAL_PAGES.length === 9,
  lib.INTERNAL_PAGES.map((page) => page.id).join(","),
);
check(
  "internal: kimlikler",
  ["settings", "extensions", "history", "downloads", "vault", "newtab", "version", "media", "cursors"].every((id) =>
    lib.INTERNAL_PAGES.some((page) => page.id === id),
  ),
);
check(
  "internal: her sayfanın başlığı ve açıklaması var",
  lib.INTERNAL_PAGES.every((page) => page.title.length > 2 && page.description.length > 10),
);
check("internal: kanonik adres", lib.internalUrl("history") === "cracknostu://history");
check(
  "internal: cracknostu:// eşleşir",
  ["settings", "extensions", "history", "downloads", "vault", "newtab", "version", "media", "cursors"].every(
    (id) => lib.pageForUrl(`cracknostu://${id}`)?.id === id,
  ),
);
check(
  "internal: chrome:// eşleşir",
  lib.pageForUrl("chrome://settings")?.id === "settings" &&
    lib.pageForUrl("chrome://extensions/")?.id === "extensions" &&
    lib.pageForUrl("chrome://version")?.id === "version",
);
check(
  "internal: about: ve kısa yol eşleşir",
  lib.pageForUrl("about:downloads")?.id === "downloads" &&
    lib.pageForUrl("cracknostu:history")?.id === "history",
);
check(
  "internal: eğik çizgi ve büyük harf",
  lib.pageForUrl("chrome://Settings/")?.id === "settings" &&
    lib.pageForUrl("CRACKNOSTU://newtab")?.id === "newtab",
);
check(
  "internal: harici site eşleşmez",
  lib.pageForUrl("https://example.com/settings") === null &&
    lib.pageForUrl("chrome-extension://abc/settings.html") === null,
);
check(
  "internal: isInternalUrl",
  lib.isInternalUrl("cracknostu://settings") &&
    lib.isInternalUrl("chrome://history") &&
    !lib.isInternalUrl("https://cracknostu.com"),
);
check(
  "internal: isInternalInput",
  lib.isInternalInput("cracknostu://settings") &&
    lib.isInternalInput("chrome://history") &&
    !lib.isInternalInput("goog") &&
    !lib.isInternalInput("chrome://unknown"),
);
check(
  "internal: çözümlenen sayfa adresi",
  lib.pageForInput("cracknostu://downloads").url === "cracknostu://downloads",
);
check(
  "internal: öneriler önek ile süzülür",
  lib.internalHints("cracknostu://se").some((page) => page.id === "settings") &&
    lib.internalHints("chrome://d").some((page) => page.id === "downloads") &&
    lib.internalHints("chrome://d").every((page) => page.url.startsWith("cracknostu://")),
);
check(
  "internal: öneri sınırı",
  lib.internalHints("cracknostu://", 3).length === 3 && lib.internalHints("google.com").length === 0,
);
check("internal: adres ipucu", lib.hintAddress(lib.internalPage("vault")).includes("cracknostu://vault"));

// Adres çubuğu: dahili adresler arama motoruna düşmez.
check(
  "adres: cracknostu:// çözümü",
  lib.resolveInput("cracknostu://settings", "google")?.url === "cracknostu://settings" &&
    lib.resolveInput("chrome://history", "duckduckgo")?.url === "cracknostu://history",
);
check(
  "adres: normal arama korunur",
  lib.resolveInput("korsan tarayıcı", "google")?.kind === "search" &&
    lib.hintFor("chrome://ver", "google").includes("Sürüm"),
);

/* --------------------------- ayar araması ------------------------------ */

const sections = lib.SETTINGS_SECTIONS ?? [];
check("ayarlar: on bir kategori", sections.length === 11, sections.map((s) => s.id).join(","));
check(
  "ayarlar: kategori başlıkları Türkçe",
  sections.every((section) => section.label.length > 2) &&
    sections.some((section) => section.label.includes("Görünüm")) &&
    sections.some((section) => section.label.includes("Kalkanlar")) &&
    sections.some((section) => section.label.includes("Kasa")),
);
check(
  "ayarlar: otuz bir arama kaydı",
  lib.SETTINGS_ENTRIES.length >= 31,
  `${lib.SETTINGS_ENTRIES.length} kayıt`,
);
check(
  "ayarlar: kimlikler benzersiz",
  new Set(lib.SETTINGS_ENTRIES.map((item) => item.id)).size === lib.SETTINGS_ENTRIES.length,
);
check(
  "ayarlar: her kayıt bir kategoriye bağlı",
  lib.SETTINGS_ENTRIES.every((item) => sections.some((section) => section.id === item.section)),
);
const shieldSearch = lib.searchSettings("kalkan");
check(
  "ayarlar: arama sonuç verir",
  shieldSearch.count > 0 && shieldSearch.matches instanceof Set && shieldSearch.sections.length > 0,
  `${shieldSearch.count} sonuç`,
);
const ramSearch = lib.searchSettings("ram modu");
const haystackOf = (entry) =>
  `${entry.title} ${entry.detail} ${entry.keywords ?? ""}`.toLocaleLowerCase("tr-TR");
check(
  "ayarlar: arama VE mantığı",
  ramSearch.count > 0 &&
    [...ramSearch.matches].every((id) => {
      const entry = lib.SETTINGS_ENTRIES.find((item) => item.id === id);
      return haystackOf(entry).includes("ram") && haystackOf(entry).includes("modu");
    }),
  `${ramSearch.count} sonuç`,
);
const emptySearch = lib.searchSettings("   ");
check(
  "ayarlar: boş arama tüm ayarları sayar",
  emptySearch.matches === null && emptySearch.count === lib.SETTINGS_ENTRIES.length,
);
check(
  "ayarlar: vurgulama parçaları",
  lib.highlightParts("Gizlilik ve kalkanlar", "kalkan").some((part) => part.match === true) &&
    lib.highlightParts("abc", "zzz").every((part) => !part.match),
);
check(
  "ayarlar: çapa → kategori",
  lib.sectionFromAnchor("privacy") === "privacy" &&
    lib.sectionFromAnchor("performance") === "system" &&
    lib.sectionFromAnchor("") === "start",
);

/* --------------------------- kısayol tablosu --------------------------- */

const electronShortcuts = require(path.join(root, "electron", "lib", "shortcuts.cjs"));
const uiActions = lib.SHORTCUTS.map((item) => item.action).sort();
const mainActions = Object.values(electronShortcuts.SHORTCUTS)
  .map((item) => item.action)
  .sort();
check("kısayol: yirmi iki belgelenmiş satır", lib.SHORTCUTS.length === 22, `${lib.SHORTCUTS.length} satır`);
const uiSet = new Set(uiActions);
const mainSet = new Set(mainActions);
// Arayüz tablosu her eylemi içerir; `tab-2…8` tek satırda (`Ctrl+1…8`) anlatılır.
const uncovered = [...mainSet].filter((action) => !uiSet.has(action) && !/^tab-[2-8]$/.test(action));
const orphan = [...uiSet].filter((action) => !mainSet.has(action));
check(
  "kısayol: arayüz tablosu ana süreçle aynı eylem kümesi",
  uncovered.length === 0 && orphan.length === 0,
  `eksik: ${uncovered.join(",") || "-"} fazla: ${orphan.join(",") || "-"}`,
);

const press = (key, mods = {}) =>
  lib.shortcutAction(
    { key, ctrlKey: false, shiftKey: false, altKey: false, metaKey: false, ...mods },
    "linux",
  );

check("kısayol: Ctrl+T yeni sekme", press("t", { ctrlKey: true }) === "new-tab");
check("kısayol: Ctrl+W kapat", press("w", { ctrlKey: true }) === "close-tab");
check("kısayol: Ctrl+Shift+T geri aç", press("t", { ctrlKey: true, shiftKey: true }) === "reopen-tab");
check("kısayol: Ctrl+Tab / Ctrl+Shift+Tab", press("Tab", { ctrlKey: true }) === "next-tab" && press("Tab", { ctrlKey: true, shiftKey: true }) === "prev-tab");
check(
  "kısayol: Ctrl+1…8 ve Ctrl+9",
  press("1", { ctrlKey: true }) === "tab-1" &&
    press("8", { ctrlKey: true }) === "tab-8" &&
    press("9", { ctrlKey: true }) === "tab-last",
);
check("kısayol: Ctrl+L / Alt+D adres", press("l", { ctrlKey: true }) === "focus-address" && press("d", { altKey: true }) === "focus-address");
check("kısayol: Ctrl+R / F5 / Ctrl+Shift+R", press("r", { ctrlKey: true }) === "reload" && press("F5") === "reload" && press("r", { ctrlKey: true, shiftKey: true }) === "hard-reload");
check("kısayol: Alt+oklar", press("ArrowLeft", { altKey: true }) === "back" && press("ArrowRight", { altKey: true }) === "forward");
check("kısayol: Ctrl+F / H / J / D", press("f", { ctrlKey: true }) === "find" && press("h", { ctrlKey: true }) === "history" && press("j", { ctrlKey: true }) === "downloads" && press("d", { ctrlKey: true }) === "bookmark");
check(
  "kısayol: yakınlaştırma",
  press("+", { ctrlKey: true }) === "zoom-in" &&
    press("=", { ctrlKey: true }) === "zoom-in" &&
    press("-", { ctrlKey: true }) === "zoom-out" &&
    press("0", { ctrlKey: true }) === "zoom-reset",
);
check("kısayol: Ctrl+Shift+B yer imleri çubuğu", press("b", { ctrlKey: true, shiftKey: true }) === "bookmarks-bar");
check("kısayol: Ctrl+B yer imleri çubuğu değil", press("b", { ctrlKey: true }) === null);
check("kısayol: F11 tam ekran", press("F11") === "fullscreen");
check("kısayol: kip olmayan tuş yok sayılır", press("t", { ctrlKey: true, shiftKey: false }) !== null && lib.shortcutAction({ key: "t", ctrlKey: true, type: "keyup" }) === null);
check("kısayol: modsuz harf eşleşmez", press("t") === null && press("a") === null);
check(
  "kısayol: sekme indeks eşlemesi",
  lib.tabIndexForAction("tab-3") === 2 &&
    lib.tabIndexForAction("tab-8") === 7 &&
    lib.tabIndexForAction("tab-last") === null &&
    lib.tabIndexForAction("new-tab") === null,
);
check("kısayol: döngü indeksi", lib.cycleIndex(0, 3, 1) === 1 && lib.cycleIndex(0, 3, -1) === 2);
check(
  "kısayol: uygulamaya özel kimlikler",
  lib.customShortcut({ key: "b", ctrlKey: true }) === "bookmarks" &&
    lib.customShortcut({ key: "n", ctrlKey: true }) === "new-window" &&
    lib.customShortcut({ key: "n", ctrlKey: true, shiftKey: true }) === "private-window",
);

/* ------------------------------ sürüm ---------------------------------- */

const pkg = JSON.parse(read("package.json"));
check("sürüm: sabit package.json ile aynı", lib.APP_VERSION === pkg.version, `${lib.APP_VERSION} / ${pkg.version}`);
check(
  "sürüm: kullanıcı aracısından Chromium",
  lib.chromiumFromUserAgent("Mozilla/5.0 Chrome/131.0.6778.85 Safari/537.36") === "131.0.6778.85",
);
check("sürüm: bilinmeyen aracı", lib.chromiumFromUserAgent("Elastic/1.0") === "");

/* ------------------------- gerçek SSR render --------------------------- */

const preferences = { ...lib.DEFAULT_PREFERENCES };
const baseProps = {
  preferences,
  onUpdate: noop,
  onLayout: noop,
  onHome: noop,
  appearance: { ...lib.DEFAULT_APPEARANCE },
  onAppearance: noop,
  onResetAppearance: noop,
  onResetAll: noop,
  onMergeWindows: noop,
  seal: null,
  onSealRefresh: asyncNoop,
  onSealSelfTest: asyncNoop,
  onMasterSet: asyncNoop,
  onMasterClear: asyncNoop,
  onSealLock: asyncNoop,
  onDohProbe: asyncNoop,
  onDoh: noop,
  onClearData: noop,
  turboSettings: preferences.turbo,
  turboStats: {
    blocked: 12,
    heavyBlocked: 3,
    cacheHits: 8,
    savedBytes: 20480,
    textMode: false,
    site: "example.com",
    enabled: true,
  },
  turboProbe: null,
  turboProbing: false,
  turboSlow: false,
  turboTextMode: false,
  turboDesktop: false,
  onTurboSettings: noop,
  onTurboProbe: noop,
  onTurboClearCache: noop,
  onTurboFastRead: noop,
  onNavigate: noop,
  onOpenInternal: noop,
  onOpenLibrary: noop,
  onNotice: noop,
  recordsReady: false,
  vaultCount: 0,
  vaultEntries: [],
  vaultLoading: false,
  onOpenVaultEntry: noop,
  onDeleteVaultEntry: noop,
  onRefreshVault: noop,
  version: { app: "1.0.0", chromium: "131.0.0.0", electron: "33.0.0", node: "22.0.0", platform: "linux" },
  shortcuts: lib.SHORTCUTS.map((item) => ({ keys: item.keys, label: item.label })),
  home: React.createElement("div", { "data-home-slot": "1" }),
};

const settings = html(React.createElement(lib.InternalPages, { ...baseProps, page: "settings" }));
check("render: ayarlar sayfası işareti", /data-settings-page/.test(settings));
check("render: sol kenar çubuğu", /data-settings-sidebar/.test(settings) && /Ayarlar/.test(settings));
check(
  "render: on bir kategori düğmesi",
  (settings.match(/data-settings-nav=/g) || []).length === 11,
  `${(settings.match(/data-settings-nav=/g) || []).length} düğme`,
);
check(
  "render: kategori etiketleri",
  ["Başlayın", "Görünüm", "Kalkanlar", "Gizlilik", "Arama", "Uzantılar", "Kasa", "İndirilenler", "Sistem", "Sıfırla", "Hakkında"].every(
    (label) => settings.includes(label),
  ),
);
check("render: canlı ayar araması", /data-settings-search/.test(settings) && /Ayarlarda arayın/.test(settings));
check(
  "render: başlangıç kategorisinde en az yirmi ayar kartı",
  (settings.match(/data-setting=/g) || []).length >= 20,
  `${(settings.match(/data-setting=/g) || []).length} kart`,
);
check("render: başlangıç kategorisi etkin", /data-settings-section="start"/.test(settings));
check("render: Hakkında bölümünde güncelleme kartı ve manuel kontrol var", /data-setting="about-updates"/.test(settings) && /data-update-check/.test(settings) && settings.includes("Güncellemeleri Denetle"));
check("ayarlar: güncelleme araması Hakkında kartına ulaşır", lib.searchSettings("güncelleme").matches?.has("about-updates") && lib.searchSettings("güncelleme").sections.includes("about"));

const privacy = html(
  React.createElement(lib.InternalPages, { ...baseProps, page: "settings", anchor: "privacy" }),
);
check("render: çapa gizlilik sekmesini açar", /data-settings-section="privacy"/.test(privacy));

const extensions = html(React.createElement(lib.InternalPages, { ...baseProps, page: "extensions" }));
check(
  "render: uzantılar sayfası",
  /data-internal-page="extensions"/.test(extensions) && /Uzantı/.test(extensions),
);
check("render: uzantılar mağaza yönlendirmesi", /Cracknostu'ya İndir|Chrome Web Store|Mağaza/.test(extensions));

const history = html(React.createElement(lib.InternalPages, { ...baseProps, page: "history" }));
check("render: geçmiş sayfası", /data-internal-page="history"/.test(history) && /Geçmiş/.test(history));
check(
  "render: geçmiş yükleme durumu",
  /Yükleniyor/.test(history) && /data-internal-header/.test(history),
);
check(
  "kaynak: geçmiş boş durumu",
  /data-empty-state/.test(read("src", "components", "InternalPages.tsx")) &&
    /Henüz geçmiş kaydı yok/.test(read("src", "components", "InternalPages.tsx")),
);

const downloads = html(React.createElement(lib.InternalPages, { ...baseProps, page: "downloads" }));
check(
  "render: indirilenler sayfası",
  /data-internal-page="downloads"/.test(downloads) && /İndirilen/.test(downloads),
);

const version = html(React.createElement(lib.InternalPages, { ...baseProps, page: "version" }));
check("render: sürüm tablosu", /data-version-table/.test(version));
check(
  "render: sürüm değerleri",
  version.includes("1.0.0") && version.includes("131.0.0.0") && /Electron/.test(version),
);
check(
  "render: kısayol listesi",
  version.includes("Ctrl+Shift+T") && version.includes("Ctrl+J") && version.includes("F11"),
);

const vault = html(React.createElement(lib.InternalPages, { ...baseProps, page: "vault" }));
check("render: kasa sayfası", /data-internal-page="vault"/.test(vault) && /Kasa/.test(vault));

const newtab = html(React.createElement(lib.InternalPages, { ...baseProps, page: "newtab" }));
check("render: yeni sekme ana sayfayı gömer", /data-home-slot/.test(newtab));

/* ------------------------------ kablolama ------------------------------ */

const app = read("src", "App.tsx");
check("App: dahili sayfa yönlendirici", /<InternalPages/.test(app) && /pageForUrl/.test(app));
check(
  "App: dahili sekmelerde native katman gizlenir",
  /!shellScreen/.test(app) && /if \(pageForUrl\(tab\.url\)\) return;/.test(app),
);
check("App: onEvent(\"shortcut\") aboneliği", /onEvent<[^>]*>\(\s*"shortcut"/.test(app));
check("App: adres odağı olayı", /cracknostu:focus-address/.test(app));
check(
  "App: ayarlar tam sayfa açılır",
  /openInternal\("settings"\)/.test(app) && /openInternal\("settings", "privacy"\)/.test(app),
);

const toolbar = read("src", "components", "Toolbar.tsx");
check(
  "Toolbar: dahili adres önerileri",
  /internalHints/.test(toolbar) && /data-internal-suggestions/.test(toolbar) && /data-internal-suggestion=/.test(toolbar),
);

const pinned = read("src", "components", "PinnedExtensions.tsx");
check(
  "PinnedExtensions: popup ikonun altında",
  /getBoundingClientRect\(\)/.test(pinned) && /clickCrxExtension\(item\.id, \{/.test(pinned),
);
check("PinnedExtensions: gerçek uzantı simgesi", /item\.icon \?/.test(pinned));

const mainCjs = read("electron", "main.cjs");
check(
  "main: popup çapası ekran koordinatına çevrilir",
  /getContentBounds\(\)/.test(mainCjs) && /closeExtensionPopups/.test(mainCjs),
);
check(
  "main: popup odak kaybında kapanır",
  /extensionPopups\.set\(id, popup\)/.test(mainCjs) && /"blur"/.test(mainCjs),
);
check(
  "main: default_popup okunur",
  /default_popup/.test(read("electron", "lib", "crx.cjs")),
);
check(
  "preload: mağaza kurulum kanalı",
  /cn:crx-install/.test(mainCjs) && /cn:crx-install/.test(read("electron", "tab-preload.cjs")),
);

/* ------------------------------- özet ---------------------------------- */

let passed = 0;
for (const [ok, name, extra] of results) {
  if (ok) {
    passed += 1;
    console.log(`✓ ${name}${extra ? `  ·  ${extra}` : ""}`);
  } else {
    console.log(`✗ ${name}${extra ? `  ·  ${extra}` : ""}`);
  }
}
console.log(`\n${passed}/${results.length} kontrol geçti`);
if (passed !== results.length) {
  console.log(`${results.length - passed} kontrol başarısız`);
  process.exitCode = 1;
}
