/**
 * Gizlilik arayüzünün **gerçek render** testi.
 *
 * Altı bileşen `react-dom/server` ile HTML'e çevrilir (Tauri gerekmez):
 * ana menü, gizlilik paneli, bul şeridi, tarama verisi diyaloğu, kilit
 * ekranı ve kitaplık. Test, kullanıcıya görünen sözleşmeyi kilitler:
 * her eylem etiketi, kısayol ipucu, gizli pencere rozeti, DoH seçenekleri,
 * şifre maskesi ve “kapalıyken hiçbir şey çizilmez” davranışı.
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

const entry = path.join(root, "node_modules", ".cache-privacy-entry.tsx");
// Giriş dosyası testin kendisi tarafından üretilir: depoda ek dosya tutulmaz.
fs.writeFileSync(
  entry,
  [
    'export { MainMenu } from "../src/components/MainMenu";',
    'export { SecurePanel } from "../src/components/SecurePanel";',
    'export { FindBar } from "../src/components/FindBar";',
    'export { ClearDataDialog } from "../src/components/ClearDataDialog";',
    'export { LockScreen } from "../src/components/LockScreen";',
    'export { LibraryPanel } from "../src/components/LibraryPanel";',
  ].join("\n"),
);

const bundle = await build({
  entryPoints: [entry],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-privacy.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const ui = require(moduleFile);

const html = (element) => renderToStaticMarkup(element);
const noop = () => {};

/* ------------------------------ ana menü ------------------------------- */

const menuProps = {
  panelRef: noop,
  onClose: noop,
  privateWindow: true,
  onNewTab: noop,
  onNewWindow: noop,
  onNewPrivateWindow: noop,
  sidebarMode: "auto",
  onSidebarMode: noop,
  onBookmarks: noop,
  onHistory: noop,
  onDownloads: noop,
  onPasswords: noop,
  onClearData: noop,
  zoom: 1.25,
  onZoom: noop,
  fullscreen: false,
  onFullscreen: noop,
  onFind: noop,
  onPrint: noop,
  onSavePage: noop,
  canSave: true,
  saving: false,
  onSettings: noop,
  onQuit: noop,
  onReload: noop,
  onCopyAddress: noop,
};

const menu = html(React.createElement(ui.MainMenu, { ...menuProps, mobile: true }));
// Masaüstü menüsü: kenar çubuğu ayarı yalnız burada görünür.
const desktopMenu = html(React.createElement(ui.MainMenu, menuProps));

check("menü: rolü ve kimliği", menu.includes('role="menu"') && menu.includes("data-main-menu"));
check("menü: gizli pencere rozeti", menu.includes("Gizli pencere"));
check("menü: yeni sekme kısayolu", menu.includes("Ctrl+T"));
check("menü: gizli pencere kısayolu", menu.includes("Ctrl+Shift+N"));
check(
  "menü: kenar çubuğu üç kip",
  desktopMenu.includes("Otomatik gizle") && desktopMenu.includes("Kapalı"),
);
check("menü: otomatik gizle seçili", desktopMenu.includes('aria-checked="true"'));
check("menü: mobilde kenar çubuğu ayarı gizli", !menu.includes("Otomatik gizle"));
check("menü: yakınlaştırma yüzdesi", menu.includes("%125"));
check("menü: tam ekran satırı", menu.includes("Tam ekran"));
check("menü: sayfa içinde bul", menu.includes("Ctrl+F"));
check("menü: tarama verilerini sil", menu.includes("Tarama verilerini sil"));
check("menü: mobil yenile/adres kopyala", menu.includes("Yenile") && menu.includes("Adresi kopyala"));
check("menü: çıkış satırı", menu.includes("Çıkış"));

/* --------------------------- gizlilik paneli --------------------------- */

const seal = {
  ready: true,
  source: "keyring",
  fingerprint: "A1B2C3D4E5F6",
  createdAt: "2026-12-07T00:00:00.000Z",
  dictionary: Array.from({ length: 30 }, (_, index) => `¤§a${index}`),
  master: true,
  locked: false,
  counts: { history: 3, bookmarks: 1, passwords: 0, downloads: 0, notes: 0 },
};

const secure = html(
  React.createElement(ui.SecurePanel, {
    status: seal,
    onRefresh: async () => {},
    onNotice: noop,
    onSelfTest: async () => null,
    onMasterSet: async () => true,
    onMasterClear: async () => true,
    onLock: async () => {},
    onProbe: async () => null,
    doh: { id: "custom", custom: "https://dns.ornek.com/dns-query" },
    onDoh: noop,
  }),
);

check("gizlilik: parmak izi gösterilir", secure.includes("A1B2C3D4E5F6"));
check("gizlilik: mühür kaynağı", secure.includes("İşletim sistemi anahtarlığı"));
check("gizlilik: koleksiyon sayaçları", secure.includes("history: 3"));
check("gizlilik: gizli dil önizlemesi", secure.includes("gizli dil") && secure.includes("+6"));
check("gizlilik: motor sınaması düğmesi", secure.includes("Motoru sına"));
check("gizlilik: ana parola kaldır/kilitle", secure.includes("Kaldır") && secure.includes("Şimdi kilitle"));
check("gizlilik: beş DoH seçeneği", (secure.match(/role="radio"/g) ?? []).length === 5);
check("gizlilik: özel adres alanı", secure.includes("dns.ornek.com/dns-query"));
check("gizlilik: DoH sondası", secure.includes("Bağlantıyı sına"));
check("gizlilik: DoH sınırı açıkça yazılı", secure.includes("WebView ağ yığını"));

/* ------------------------------ bul şeridi ----------------------------- */

const find = html(
  React.createElement(ui.FindBar, {
    onSearch: async () => ({ matches: 4, index: 2, active: true }),
    onStep: async () => null,
    onClose: noop,
  }),
);
check("bul: arama rolü", find.includes('role="search"'));
check("bul: kimlik ve giriş", find.includes("data-find-bar") && find.includes("Sayfada ara"));
check("bul: gezinme düğmeleri", find.includes("Önceki eşleşme") && find.includes("Sonraki eşleşme"));

/* --------------------------- tarama verisi ----------------------------- */

const clear = html(
  React.createElement(ui.ClearDataDialog, { onClose: noop, onClear: async () => 3, onNotice: noop }),
);
check("tarama: dört hedef", (clear.match(/role="checkbox"/g) ?? []).length === 4);
check("tarama: geçmiş varsayılan seçili", clear.includes('aria-checked="true"'));
check("tarama: geri alınamaz uyarısı", clear.includes("geri alınamaz"));
check("tarama: sil düğmesi", clear.includes("Verileri sil"));

/* ----------------------------- kilit ekranı ---------------------------- */

const lock = html(
  React.createElement(ui.LockScreen, {
    fingerprint: "A1B2C3D4E5F6",
    onUnlock: async () => true,
    onSkip: noop,
  }),
);
check("kilit: kasa kilitli başlığı", lock.includes("Kasa kilitli"));
check("kilit: parola alanı maskeli", lock.includes('type="password"'));
check("kilit: parmak izi", lock.includes("A1B2C3D4E5F6"));
check("kilit: parolasız devam", lock.includes("Parolasız devam et"));
check("kilit: kilidi aç düğmesi", lock.includes("Kilidi aç"));

/* ------------------------------ kitaplık ------------------------------- */

const closed = html(
  React.createElement(
    ui.LibraryPanel,
    { tab: null, onTab: noop, onClose: noop, currentUrl: "", currentTitle: "", onNavigate: noop, ready: true, onNotice: noop },
  ),
);
check("kitaplık: kapalıyken çizilmez", closed === "");

const library = html(
  React.createElement(ui.LibraryPanel, {
    tab: "passwords",
    onTab: noop,
    onClose: noop,
    currentUrl: "https://ornek.com/sayfa",
    currentTitle: "Örnek",
    onNavigate: noop,
    ready: true,
    onNotice: noop,
  }),
);
check("kitaplık: dört sekme düğmesi", (library.match(/role="tab"/g) ?? []).length === 4);
check("kitaplık: şifre formu", library.includes("Şifre ekle") || library.includes("Kaydet"));
check("kitaplık: arama kutusu", library.includes("Ara"));

/* ------------------------------- özet ---------------------------------- */

let passed = 0;
for (const [ok, name, extra] of results) {
  if (ok) {
    passed += 1;
    console.log(`ok ${passed} - ${name}${extra ? `  ·  ${extra}` : ""}`);
  } else {
    console.log(`not ok - ${name}${extra ? `  ·  ${extra}` : ""}`);
  }
}
console.log("─".repeat(58));
console.log(`${passed}/${results.length} kontrol geçti`);
process.exit(passed === results.length ? 0 : 1);
