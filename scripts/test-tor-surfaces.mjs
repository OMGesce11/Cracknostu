/**
 * Tor özel penceresi + sekme hover kartı + MV3 uzantı yüzeyleri sözleşmesi.
 *
 * Üç kullanıcı hatasını kilitler:
 *
 *  1. **Tor özel penceresi** — `Alt+Shift+N` / menü, `tor-ephemeral-*` bellek
 *     bölümü, SOCKS5 proxy, kapanışta iz temizliği, mor tema ve indirme
 *     bağlantısı.
 *  2. **Hover kartı** — arka sayfa gizlenmez; kart ayrı, çerçevesiz, şeffaf,
 *     odak çalmayan üst katman penceresidir.
 *  3. **Uzantı pencereleri** — popup/yan panel/options aynı ortak oturumda,
 *     `sandbox:false`, ortak preload olmadan; `options_page` gerçek sekmede;
 *     `crx_reload` + servis çalışanı hata metni.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const main = read("electron", "main.cjs");
const tabs = read("electron", "lib", "tabs.cjs");
const crx = read("electron", "lib", "crx.cjs");
const shortcutsCjs = read("electron", "lib", "shortcuts.cjs");
const shortcutsTs = read("src", "lib", "shortcuts.ts");
const bridge = read("src", "lib", "bridge.ts");
const seal = read("src", "lib", "seal.ts");
const app = read("src", "App.tsx");
const home = read("src", "components", "HomePage.tsx");
const toolbar = read("src", "components", "Toolbar.tsx");
const menu = read("src", "components", "MainMenu.tsx");
const css = read("src", "index.css");
const strip = read("src", "components", "TabStrip.tsx");
const crxSection = read("src", "components", "CrxSection.tsx");
const crxLib = read("src", "lib", "crx.ts");
const chromeBridge = read("electron", "lib", "chrome-bridge.cjs");
const tor = require(path.join(root, "electron", "lib", "tor.cjs"));

const functionBody = (source, name) => {
  const start = source.indexOf(`function ${name}`);
  if (start < 0) return "";
  const end = source.indexOf("\nfunction ", start + 10);
  return source.slice(start, end < 0 ? undefined : end);
};
const popupBody = functionBody(main, "openExtensionPopup");

/* ------------------------------------------------------------------ */
/* 1 · Tor özel penceresi                                             */
/* ------------------------------------------------------------------ */

check("kısayol: Tor eylemi iki dosyada", shortcutsCjs.includes('"tor-window"') && shortcutsTs.includes('"tor-window"'));
check("kısayol: Alt+Shift+N eşlemesi", shortcutsCjs.includes("alt && shift && !ctrl") && shortcutsCjs.includes('key === "n"'));
check("kısayol: menü etiketi", shortcutsCjs.includes("Tor ile yeni özel pencere") && shortcutsTs.includes("Tor ile yeni özel pencere"));
check("köprü: windowNew Tor bayrağını gönderir", /windowNew\(privateWindow = false, torWindow = false\)/.test(seal) && seal.includes('"window_new", { private: privateWindow, tor: torWindow }'));
check("boot: Tor alanları dörtlü", ["torWindow", "torPort", "torActive"].every((field) => new RegExp(`${field}\\??:`).test(bridge)));
check("ana süreç: window_new Tor dalı", /window_new[\s\S]{0,600}detectPort\(\{ envPort: process\.env\.CN_TOR_SOCKS \}\)/.test(main));
check("ana süreç: memory-only bölüm", /tor-ephemeral-\$\{Date\.now\(\)\}/.test(main) && main.includes("const privateMode = Boolean(isPrivate || torWindow)") && /privateMode\s*\? session\.fromPartition\(partition\)/.test(main));
check("ana süreç: kalıcı olmayan oturum", /createWindow\(\{[\s\S]{0,400}torWindow/.test(main) && !/tor-ephemeral[\s\S]{0,80}persist:/.test(main));
check("ana süreç: proxy sekmelerden önce", /tabSession\s*\.setProxy\(torPort \? proxyFor\(torPort\)/.test(main) && main.indexOf("setProxy(torPort ? proxyFor(torPort)") < main.indexOf("entry.tabs = createTabManager"));
check("ana süreç: kapanışta proxy sıfırlanır", main.includes('setProxy({ mode: "direct" })') && main.includes("clearStorageData") && main.includes("clearCache"));
check("ana süreç: Tor durum rozetini döner", /torStatus:\s*torWindow[\s\S]{0,500}downloadUrl:\s*DOWNLOAD_URL/.test(main));
check("arayüz: Alt+Shift+N eylemi", app.includes('case "tor-window"') && app.includes("handleNewTorWindow"));
check("arayüz: Tor teması işareti", app.includes('dataset.torWindow = "true"'));
check(
  "arayüz: canlı Tor izleme + kopunca engel ekranı",
  app.includes("connectTorWindow()") &&
    app.includes("setTorWindowActive(result.active)") &&
    app.includes("data-tor-killswitch") &&
    app.includes("IP sızıntısını önlemek için trafik durduruldu"),
);
check(
  "kill-switch: Tor yokken doğrudan bağlantı yok",
  tor.blockedProxy().proxyRules === "socks5://127.0.0.1:1" &&
    tor.blockedProxy().mode === "fixed_servers" &&
    /setProxy\(torPort \? proxyFor\(torPort\) : blockedProxy\(\)\)/.test(main) &&
    /window_tor_connect[\s\S]{0,1800}blockedProxy\(\)/.test(main),
);
check(
  "webrtc: Tor penceresi proxy dışı UDP'yi kapatır",
  main.includes('hardenWebRTC(shellView.webContents)') &&
    tabs.includes('hardenWebRTC(view.webContents)') &&
    main.includes("torWindow: Boolean(torWindow),"),
);
check("ana süreç: pencere Tor proxy'sini sonradan bağlar", /window_tor_connect[\s\S]{0,500}setProxy\(proxyFor\(port\)\)/.test(main));
check("CSS: koyu mor Tor paleti", css.includes('html[data-tor-window="true"]') && /--color-canvas:\s*#/.test(css.slice(css.indexOf('html[data-tor-window="true"]'))));
const trLocale = fs.readFileSync(path.join(root, "src", "i18n", "locales", "tr.ts"), "utf8");
check(
  "menü: Tor satırı",
  menu.includes('t("app.torWindow")') &&
    menu.includes("onNewTorWindow") &&
    trLocale.includes("Tor ile Yeni Özel Pencere"),
);
check(
  "araç çubuğu: Tor rozeti",
  toolbar.includes("data-tor-window-badge") &&
    toolbar.includes('t("toolbar.newPrivate")') &&
    trLocale.includes("Tor Özel Pencere"),
);
check("yeni sekme: Tor bilgi kartı + indirme", home.includes("data-tor-home-card") && home.includes("data-tor-home-download") && home.includes("data-tor-home-status"));
check("yeni sekme: bağlantı ve indirme metni", home.includes("Tor Ağına Bağlandı") && home.includes("Tor İndir") && home.includes("Tor bulunamadı"));

/* Tor yardımcıları gerçekten doğru mu? */
{
  const proxy = tor.proxyFor(9050);
  assert.deepEqual(proxy, { proxyRules: "socks5://127.0.0.1:9050", proxyBypassRules: "<-loopback>" });
  check("tor: proxyFor geçersiz portu reddeder", tor.proxyFor(0) === null && tor.proxyFor("abc") === null);
  check("tor: resmî indirme adresi", tor.DOWNLOAD_URL === "https://www.torproject.org/download/" && tor.DOWNLOAD_TR.endsWith("/tr/download/"));

  const probe = async (port) => port === 9150;
  const found = await tor.detectPort({ probe });
  check("tor: 9150 otomatik algılanır", found === 9150);
  const envPort = await tor.detectPort({ envPort: "19050", probe: async (port) => port === 19050 });
  check("tor: CN_TOR_SOCKS öncelikli", envPort === 19050);
  const missing = await tor.detectPort({ probe: async () => false });
  check("tor: Tor yoksa null", missing === null);
}

/* ------------------------------------------------------------------ */
/* 2 · Sekme durumu: hover kartı yok, 📊 paneli var                    */
/* ------------------------------------------------------------------ */

const statusDialog = read("src", "components", "TabStatusDialog.tsx");
const sidebar = read("src", "components", "Sidebar.tsx");
check(
  "kart: sekme hover kartı tamamen kaldırıldı",
  !strip.includes("Bellek ölçülüyor") &&
    !strip.includes("data-tab-card") &&
    !strip.includes("showTabCard") &&
    !strip.includes("hideTabCard") &&
    !strip.includes("onTabMetrics"),
);
check(
  "durum: kenar çubuğunda 📊 Sekme Durumu düğmesi",
  sidebar.includes("data-tab-status-toggle") &&
    sidebar.includes('t("app.tabStatus")') &&
    sidebar.includes("onOpenTabStatus"),
);
check(
  "durum: panel tüm sekmelerin gerçek RAM ve ses durumunu listeler",
  statusDialog.includes("data-tab-status") &&
    statusDialog.includes("data-tab-status-row") &&
    statusDialog.includes("memoryMB") &&
    statusDialog.includes("audible") &&
    statusDialog.includes("setInterval(() => void refresh(), 2000)"),
);
check(
  "durum: panel App'e bağlı, eski hover ölçümü geçilmiyor",
  app.includes("<TabStatusDialog") &&
    app.includes("onMetrics={() => tabMetrics()}") &&
    !app.includes("onTabMetrics="),
);

/* ------------------------------------------------------------------ */
/* ------------------------------------------------------------------ */
/* 3 · Uzantı yüzeyleri                                               */
/* ------------------------------------------------------------------ */

check(
  "popup: ortak oturum + sandbox kapalı",
  popupBody.includes("session: sharedTabSession()") &&
    popupBody.includes("sandbox: false") &&
    popupBody.indexOf("session: sharedTabSession()") < popupBody.indexOf("sandbox: false"),
);
check("yan panel: ortak oturum + sandbox kapalı", /openSidePanel[\s\S]{0,1600}session:\s*sharedTabSession\(\)[\s\S]{0,300}sandbox:\s*false/.test(main));
check("popup: koyu yükleme zemini (#111622)", popupBody.includes('backgroundColor: "#111622"') && main.includes("paintWhenInitiallyHidden: true"));
check("popup/panel: did-finish-load yedeği", (main.match(/did-finish-load/g) || []).length >= 2);
check("sekme: uzantı sayfasına kabuk preload'u yüklenmez", tabs.includes('extensionPage ? {} : { preload: tabPreloadPath }') && tabs.includes("sandbox: extensionPage ? false : true"));
check("crx: options_page ve options_ui.page okunur", crx.includes("manifest?.options_page || manifest?.options_ui?.page") && crx.includes("hasOptions"));
check("crx: options adresi üretilir", crx.includes("function optionsUrl") && crx.includes("chrome-extension://${id}/${relative}"));
check("tıklama: onClicked + action.onClicked gönderilir", main.includes('"browserAction.onClicked"') && main.includes('"action.onClicked"'));
check("tıklama: options sayfası gerçek sekmede", /createNativeTab\(entry, options, true\)/.test(main) && main.includes('return { kind: "options", url: options }'));
check("onarım: crx_reload uzantıyı söküp yeniden yükler", /crx_reload[\s\S]{0,500}unloadChromeExtension\(id\)[\s\S]{0,200}loadChromeExtension\(item\.id, item\.path\)/.test(main));
check("onarım: servis çalışanı hataları yakalanır", main.includes("extensionHealth") && main.includes("noteExtensionError") && main.includes("running-status-changed"));
check("onarım: liste hata alanını taşır", main.includes("extensionHealth.get(item.id)") && main.includes("deprecated") && crxLib.includes("error: typeof record.error"));
check("onarım: UI yeniden yükle düğmesi", crxSection.includes("data-crx-reload") && crxSection.includes("reloadCrxExtension"));
check("onarım: UI konsol hatası gösterir", crxSection.includes("data-crx-error") && crxSection.includes("item.error"));
check("onarım: seçenekler menüsü", crxSection.includes("openCrxOptions") && crxSection.includes("item.hasOptions"));
check("izinler: MV3 yüzeyi genişletildi", ["declarativeNetRequest", "cookies", "webNavigation", "scripting", "storage"].every((name) => chromeBridge.includes(name)) && chromeBridge.includes("extensionPermissions"));
check("izinler: mikrofon/kamera otomatik", chromeBridge.includes("setPermissionRequestHandler") && chromeBridge.includes("media") && chromeBridge.includes("setDisplayMediaRequestHandler"));

/* ------------------------------------------------------------------ */
/* 4 · Statik declarativeNetRequest kuralları                          */
/* ------------------------------------------------------------------ */

{
  const dnr = require(path.join(root, "electron", "lib", "dnr.cjs"));
  const blockRule = {
    id: 1,
    priority: 2,
    action: { type: "block" },
    condition: { urlFilter: "||ads.example.com^", resourceTypes: ["script", "xmlhttprequest"] },
  };
  const allowRule = {
    id: 2,
    priority: 5,
    action: { type: "allow" },
    condition: { urlFilter: "||ads.example.com/ok.js" },
  };
  const compiled = dnr.compileRules([blockRule, allowRule, { id: 3, action: { type: "block" }, condition: {} }], "abc");
  // Boş koşul (her isteği engellerdi) derlenmez.
  check("dnr: boş koşul reddedilir", compiled.length === 2);
  check("dnr: alt alan adı + tür eşleşir", dnr.ruleMatches(compiled[0], { url: "https://cdn.ads.example.com/x.js", resourceType: "script" }));
  check("dnr: farklı alan adı eşleşmez", !dnr.ruleMatches(compiled[0], { url: "https://notads.example.com/x.js", resourceType: "script" }));
  check("dnr: yanlış kaynak türü eşleşmez", !dnr.ruleMatches(compiled[0], { url: "https://ads.example.com/x.png", resourceType: "image" }));
  check("dnr: allow kuralı önceliklidir", dnr.compileRules([blockRule, allowRule], "abc").map((rule) => rule.priority).join(",") === "2,5");
  check("dnr: requestDomains koşulu", dnr.ruleMatches(
    dnr.compileRules([{ id: 4, action: { type: "block" }, condition: { requestDomains: ["tracker.test"] } }], "abc")[0],
    { url: "https://a.tracker.test/pixel", resourceType: "image" },
  ));

  const dir = fs.mkdtempSync(path.join(require("node:os").tmpdir(), "cn-dnr-"));
  fs.writeFileSync(path.join(dir, "rules.json"), JSON.stringify([blockRule]));
  const engine = dnr.createDnrEngine();
  const count = engine.addExtension("ext1", dir, { declarative_net_request: { rule_resources: [{ id: "r", enabled: true, path: "rules.json" }] } });
  check("dnr: manifest kural dosyası yüklenir", count === 1);
  const verdict = engine.evaluate({ url: "https://ads.example.com/a.js", resourceType: "xhr" });
  check("dnr: istek engellenir", verdict?.cancel === true && verdict.extensionId === "ext1");
  check("dnr: temiz istek geçer", engine.evaluate({ url: "https://example.com/app.js", resourceType: "script" }) === null);
  check("dnr: kaldırınca kural düşer", engine.removeExtension("ext1") && engine.evaluate({ url: "https://ads.example.com/a.js", resourceType: "xhr" }) === null);
  fs.rmSync(dir, { recursive: true, force: true });
  check("dnr: kalkan zincirine bağlı", read("electron", "lib", "shield.cjs").includes("extensionRules?.(details)") && main.includes("extensionRules: (details) => extensionRuleMatcher"));
}

/* ------------------------------------------------------------------ */
/* Rapor                                                              */
/* ------------------------------------------------------------------ */

let failed = 0;
for (const [ok, name, extra] of results) {
  if (ok) {
    console.log(`✓ ${name}`);
  } else {
    failed += 1;
    console.log(`✗ ${name}${extra ? ` (${extra})` : ""}`);
  }
}
console.log(`\n${results.length - failed}/${results.length} kontrol geçti`);
if (failed) process.exitCode = 1;
