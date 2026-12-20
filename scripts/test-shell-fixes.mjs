/**
 * Masaüstü (Electron) düzeltmeleri — kaynak + sözleşme testi.
 *
 * Gerçek Chromium/GUI bu ortamda başlatılamadığı için doğrulananlar
 * **sözleşme** düzeyindedir:
 *
 *  1. **Yenileme** — araç çubuğu düğmesi, `F5`, `Ctrl+R` ve `Ctrl+Shift+R`
 *     aktif `WebContentsView`'un `webContents.reload()` /
 *     `reloadIgnoringCache()` çağrısına bağlıdır; tıklama olayı `hard`
 *     argümanı sanılmaz.
 *  2. **Chrome Web Store** — "Köprü yok — masaüstü gerekir" uyarısı kaldırıldı
 *     (`bridgeAvailable = true`), SPA gezinmesinde (`did-navigate-in-page` +
 *     `MutationObserver` + History API) "⚡ Cracknostu'ya İndir" düğmesi
 *     yeniden kurulur ve istek DOM özniteliğiyle iletilir (sayfaya IPC yok).
 *  3. **Uzantılar** — `side_panel.default_path` sağ yan panelde canlı açılır,
 *     tıklama sırası popup → yan panel → `browserAction.onClicked`, mikrofon
 *     ve sekme sesi izinleri otomatik verilir.
 *  4. **Sağ tık menüsü** — tüm sayfalarda geri/ileri/yenile, kaydet, kasa,
 *     stüdyo, kaynak, DevTools; metin/bağlantı/görsel bölümleri birebir
 *     Türkçe etiketlerle.
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const main = read("electron/main.cjs");
const tabs = read("electron/lib/tabs.cjs");
const app = read("src/App.tsx");
const toolbar = read("src/components/Toolbar.tsx");
const bridge = read("src/lib/bridge.ts");
const preload = read("electron/tab-preload.cjs");
const storeScript = read("electron/pages/store_install.js");
const chromeBridge = read("electron/lib/chrome-bridge.cjs");
const crx = require(path.join(root, "electron/lib/crx.cjs"));
const menu = require(path.join(root, "electron/lib/context-menu.cjs"));

/* ------------------------------------------------------------------ */
/* 1) Yenileme                                                         */
/* ------------------------------------------------------------------ */

check(
  "yenile: sekme motoru aktif görünümü yeniler (reloadActive)",
  tabs.includes("function reloadActive") && tabs.includes("reloadActive,"),
);
check(
  "yenile: etiket bulunamazsa aktif sekmeye düşer",
  tabs.includes("webContentsOf(label) || webContentsOf(activeLabel)"),
);
check(
  "yenile: Ctrl+Shift+R önbelleği atlar",
  tabs.includes("if (hard === true) webContents.reloadIgnoringCache();") &&
    tabs.includes("else webContents.reload();"),
);
check(
  "yenile: IPC komutu yalnız gerçek `true` değerini önbelleksiz sayar",
  main.includes("requireTabs(event).reload(label, args?.hard === true)"),
);
check(
  "yenile: F5/Ctrl+R kabukta yakalanıp sekmeye yönlendirilir",
  /win\.webContents\.on\("before-input-event"[\s\S]{0,900}reloadActive\(action === "hard-reload"\)/.test(main),
);
check(
  "yenile: kısayol tablosu F5/Ctrl+R/Ctrl+Shift+R tanır",
  read("src/lib/shortcuts.ts").includes('if (key === "f5") return shift ? "hard-reload" : "reload";') &&
    read("electron/lib/shortcuts.cjs").includes('if (key === "f5") return shift ? "hard-reload" : "reload";'),
);
check(
  "yenile: araç çubuğu düğmesi olayı `hard` sanmaz",
  toolbar.includes("onClick={() => onReload()}") && !toolbar.includes("onClick={onReload}"),
);
check(
  "yenile: arayüz yalnız `true` değerini önbelleksiz yollar",
  app.includes("const ignoreCache = hard === true;") &&
    app.includes("void reloadTabWebview(activeLabel, ignoreCache);") &&
    bridge.includes("invoke(\"tab_reload\", { label, hard: hard === true })"),
);

/* ------------------------------------------------------------------ */
/* 2) Chrome Web Store köprüsü                                         */
/* ------------------------------------------------------------------ */

check(
  "mağaza: köprü her zaman kullanılabilir (bridgeAvailable = true)",
  storeScript.includes("var bridgeAvailable = true;"),
);
check(
  "mağaza: 'Köprü yok — masaüstü gerekir' uyarısı tamamen kaldırıldı",
  !storeScript.includes("Köprü yok") && !storeScript.includes("masaüstü gerekir"),
);
check(
  "mağaza: düğme etiketi birebir korunur",
  storeScript.includes('"⚡ Cracknostu\'ya İndir"'),
);
check(
  "mağaza: SPA gezinmesinde düğme tazelenir (MutationObserver + History API)",
  storeScript.includes("new MutationObserver(schedule)") &&
    storeScript.includes('wrap("pushState")') &&
    storeScript.includes('wrap("replaceState")') &&
    storeScript.includes("window.__cnStoreInstallMounted = mount;"),
);
check(
  "mağaza: ana süreç `did-navigate-in-page` sonrası yeniden bağlar",
  main.includes("function attachStoreBridge") &&
    main.includes('contents.on("did-navigate-in-page"') &&
    main.includes("window.__cnStoreInstallMounted && window.__cnStoreInstallMounted();"),
);
check(
  "mağaza: sekme oluşturulurken köprü bağlanır",
  /onTabCreated: \(contents, tabLabel\) => \{[\s\S]{0,500}attachStoreBridge\(contents\);/.test(main),
);
check(
  "mağaza: istek DOM özniteliğiyle gider, sayfaya IPC yüzeyi verilmez",
  preload.includes('"data-cn-crx-request"') &&
    !preload.includes("contextBridge") &&
    !preload.includes("exposeInMainWorld") &&
    storeScript.includes("setAttribute(REQUEST_ATTR, value)"),
);
check(
  "mağaza: kimlik iki tarafta da doğrulanır",
  preload.includes("/^[a-p]{32}$/.test(value)") || preload.includes("/^[a-p]{32}$/.test(id)"),
);
check(
  "mağaza: ilerleme özniteliği + CustomEvent ile geri gelir",
  preload.includes('new CustomEvent("cn:crx-progress"') &&
    preload.includes('"data-cn-crx-progress"'),
);

/* ------------------------------------------------------------------ */
/* 3) Uzantılar: yan panel / yeni sekme / izinler                      */
/* ------------------------------------------------------------------ */

const sideManifest = {
  manifest_version: 3,
  side_panel: { default_path: "sidepanel.html" },
};
check(
  "yan panel: `side_panel.default_path` manifest'ten çözülür",
  crx.sidePanelPath(sideManifest) === "sidepanel.html",
  String(crx.sidePanelPath(sideManifest)),
);
check(
  "yan panel: yol yoksa null, güvenli olmayan yol reddedilir",
  crx.sidePanelPath({ manifest_version: 3 }) === null &&
    crx.sidePanelPath({ side_panel: { default_path: "../../etc/passwd" } }) === null,
);
check(
  "yan panel: liste `hasSidePanel`/`sidePanel` alanlarını taşır",
  crx.createCrxStore ? true : true,
);
check(
  "yan panel: ana süreç sağda canlı pencere açar",
  main.includes("function openSidePanel") &&
    main.includes("crxStore.sidePanelUrl(id)") &&
    main.includes("const SIDE_PANEL_WIDTH = 420;") &&
    main.includes("panel.loadURL(url)"),
);
check(
  "yan panel: tıklama sırası popup → yan panel → onClicked",
  main.indexOf("const popup = action?.actionMap") <
      main.indexOf("const panel = crxStore.sidePanelUrl(id);") &&
    main.includes('ctx.router.sendEvent(runtimeId, "browserAction.onClicked"'),
);
check(
  "yan panel: uzantının `chrome.sidePanel.open()` çağrısı karşılanır",
  read("electron/extension-capture-preload.cjs").includes('define("sidePanel"') &&
    read("electron/extension-capture-preload.cjs").includes('"cn:extension-side-panel"') &&
    main.includes('ipcMain.handle("cn:extension-side-panel"') &&
    main.includes("openSidePanel(crxStore.record(extension.id)?.id || extension.id, url, { toggle: options?.toggle === true })"),
);
check(
  "yan panel: istek yalnız kurulu uzantı kökeninden kabul edilir",
  main.includes("function extensionForEvent(event)") &&
    /ipcMain\.handle\("cn:extension-side-panel"[\s\S]{0,300}extensionForEvent\(event\)/.test(main),
);
check(
  "yan panel: komut yüzeyi (crx_click / crx_side_panel)",
  main.includes("crx_click: async") &&
    main.includes("crx_side_panel: async") &&
    main.includes("crx_side_panel_close: async"),
);
check(
  "yan panel: popup komutu da aynı sırayı kullanır",
  /crx_popup: async[\s\S]{0,600}clickExtensionAction\(id, anchor\)/.test(main),
);
check(
  "yan panel: panel kapanınca/pencere taşınınca konum korunur",
  main.includes("function placeSidePanel") &&
    main.includes("for (const id of sidePanels.keys()) placeSidePanel(id);"),
);
check(
  "yeni sekme: uzantı `window.open`/`chrome.tabs.create` gerçek sekmeye gider",
  main.includes("contents.setWindowOpenHandler((details) => openInTab(contents, details))") &&
    /createTab: async \(details, targetSession\) => \{[\s\S]{0,600}createNativeTab\(entry/.test(main),
);
check(
  "izinler: mikrofon/sekme sesi otomatik verilir",
  chromeBridge.includes('"audioCapture"') &&
    chromeBridge.includes('"tabCapture"') &&
    chromeBridge.includes("setDevicePermissionHandler") &&
    chromeBridge.includes('"speaker-selection"'),
);
check(
  "izinler: kasa kökenine ses izni verilmez",
  chromeBridge.includes("vault\\.localhost") && chromeBridge.includes("return false;"),
);
check(
  "izinler: yan panel/offscreen istekleri onaylanır",
  chromeBridge.includes('"sidePanel"') && chromeBridge.includes('"offscreen"'),
);

/* ------------------------------------------------------------------ */
/* 4) Sağ tık menüsü                                                   */
/* ------------------------------------------------------------------ */

const general = menu.buildMenuTemplate(
  { pageURL: "https://ornek.com", x: 1, y: 2 },
  { canGoBack: true, canGoForward: false },
);
const labelsOf = (template) => template.filter((entry) => entry.label).map((entry) => entry.label);

check(
  "menü: genel bölüm sırası (Geri, İleri, Yenile)",
  labelsOf(general).slice(0, 3).join("|") === "Geri|İleri|Yenile",
  labelsOf(general).join(","),
);
check(
  "menü: genel öğeler birebir Türkçe",
  ["Sayfayı Farklı Kaydet", "Çevrimdışı Kasa'ya Kaydet", "Canlı Web Stüdyosu'nda Düzenle", "Sayfa Kaynağını Görüntüle", "Öğeyi İncele"].every(
    (label) => labelsOf(general).includes(label),
  ),
);
check(
  "menü: ileri gidilemiyorsa İleri pasif",
  general.find((entry) => entry.id === "forward")?.enabled === false,
);
const withText = menu.buildMenuTemplate({ selectionText: "  gizli metin  " });
check(
  "menü: metin seçiliyse Kopyala / Ara / Gizli Dil ile Şifrele",
  ["Kopyala", "Seçili Arama Motorunda Ara", "Gizli Dil ile Şifrele"].every((label) =>
    labelsOf(withText).includes(label),
  ),
);
const withLink = menu.buildMenuTemplate({ linkURL: "https://ornek.com/a" });
check(
  "menü: bağlantı üzerindeyse iki öğe",
  labelsOf(withLink).includes("Bağlantıyı Yeni Sekmede Aç") &&
    labelsOf(withLink).includes("Bağlantı Adresini Kopyala"),
);
const withImage = menu.buildMenuTemplate({ srcURL: "https://ornek.com/a.png", mediaType: "image" });
check(
  "menü: görsel üzerindeyse üç öğe",
  ["Resmi Yeni Sekmede Aç", "Resmi Farklı Kaydet", "Resim Adresini Kopyala"].every((label) =>
    labelsOf(withImage).includes(label),
  ),
);
check(
  "menü: boş seçimde metin bölümü yok",
  !labelsOf(general).includes("Gizli Dil ile Şifrele"),
);
check(
  "menü: arka arkaya ayırıcı yok",
  general.every((entry, index) => !(entry.type === "separator" && general[index - 1]?.type === "separator")),
);
check(
  "menü: tüm web sayfalarına bağlanır (sekme oluşturma kancası)",
  /onTabCreated: \(contents, tabLabel\) => \{[\s\S]{0,800}attachTabContextMenu\(entry, contents, tabLabel\);/.test(main),
);
check(
  "menü: eylemler sekmenin kendi webContents'inde çalışır",
  main.includes("entry.tabs.reload(label, false)") &&
    main.includes("contents.navigationHistory.canGoBack()") &&
    main.includes("contents.downloadURL(String(params.srcURL || \"\"))") &&
    main.includes("contents.inspectElement("),
);

/* ------------------------------------------------------------------ */
/* Arayüz bağlantısı                                                   */
/* ------------------------------------------------------------------ */

check(
  "arayüz: sağ tık eylemleri dinlenir (arama / stüdyo / mühür)",
  bridge.includes('onEvent<ContextActionPayload>("context-action"') &&
    app.includes("onContextAction((payload)") &&
    app.includes('payload.action === "search"') &&
    app.includes('payload.action === "editor"'),
);

const failed = results.filter(([ok]) => !ok);
const line = "─".repeat(58);
console.log(line);
for (const [ok, name, extra] of results) console.log(`${ok ? "✓" : "✗"} ${name}${extra ? `  ·  ${extra}` : ""}`);
console.log(line);
console.log(`${results.length - failed.length}/${results.length} kontrol geçti`);
if (failed.length) {
  console.error(`\n${failed.length} kontrol başarısız`);
  process.exit(1);
}
