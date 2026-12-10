/**
 * HTML5 tam ekran + pencere odağı sözleşmesi.
 *
 * İki davranış kilitlenir:
 *
 *  1. **Video tam ekranı.** Sayfa `requestFullscreen()` çağırdığında Chromium
 *     `enter-html-full-screen` yayar → ana süreç pencereyi tam ekrana alır ve
 *     arayüze `html-fullscreen-change` gönderir → React kenar çubuğu, sekme
 *     şeridi ve araç çubuğunu **tamamen** gizler; `ESC`/çıkışta hepsi geri
 *     gelir. Chrome'daki gibi kenarlıksız, %100 video.
 *  2. **Odak çalma yok.** Pencere `alwaysOnTop` değildir; arka plan
 *     senkronizasyonu `show()` / `focus()` / `moveTop()` çağırmaz ve pencere
 *     aktif değilken alt webview'e odak verilmez.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const main = read("electron", "main.cjs");
const tabs = read("electron", "lib", "tabs.cjs");
const bridge = read("src", "lib", "bridge.ts");
const app = read("src", "App.tsx");

/* ------------------------------------------------------------------ */
/* 1 · Ana süreç: olaylar                                             */
/* ------------------------------------------------------------------ */

check("tabs: `enter-html-full-screen` dinleniyor", tabs.includes('webContents.on("enter-html-full-screen"'));
check("tabs: `leave-html-full-screen` dinleniyor", tabs.includes('webContents.on("leave-html-full-screen"'));
check("tabs: arayüze `html-fullscreen-change` yayılıyor", tabs.includes('emit("html-fullscreen-change", { label, fullscreen: on })'));
check("tabs: pencere kancası çağrılıyor", tabs.includes("hooks.onHtmlFullscreen?.(label, on)"));
check("tabs: sekme kapanınca tam ekrandan çıkılır", /if \(entry\.htmlFullscreen\) setHtmlFullscreen\(label, entry, false\)/.test(tabs));
check("tabs: tam ekran durumu sekme başına izlenir", /htmlFullscreen: false/.test(tabs) && /entry\.htmlFullscreen = on/.test(tabs));

check("main: kanca pencereyi tam ekrana alır", /onHtmlFullscreen: \(_label, on\) => \{[\s\S]{0,320}win\.setFullScreen\(on\);/.test(main));
check("main: tam ekran pencereleri izlenir", main.includes("htmlFullscreenWindows.add(finalLabel)"));
check("main: F11/OS çıkışında arayüz sıfırlanır", /win\.on\("leave-full-screen", \(\) => \{[\s\S]{0,200}emit\("html-fullscreen-change", \{ label: finalLabel, fullscreen: false \}/.test(main));
check("main: pencere kapanınca durum temizlenir", /win\.on\("closed", \(\) => \{\s*htmlFullscreenWindows\.delete\(finalLabel\);/.test(main));

/* ------------------------------------------------------------------ */
/* 2 · Pencere odağı                                                  */
/* ------------------------------------------------------------------ */

check("main: `alwaysOnTop: false` açıkça ayarlı", /alwaysOnTop: false,/.test(main));
check("main: `moveTop` hiç çağrılmıyor", !main.includes("moveTop(") && !tabs.includes("moveTop("));
check("main: `setAlwaysOnTop(true)` yok", !/setAlwaysOnTop\(\s*true\s*\)/.test(main));
check(
  "main: pencereyi öne alan tek çağrı ilk yükleme",
  (main.match(/win\.show\(\)/g) || []).length === 1 && /did-finish-load", \(\) => \{ if \(!win\.isDestroyed\(\)\) win\.show\(\); \}\)/.test(main),
  JSON.stringify((main.match(/win\.show\(\)/g) || []).length),
);
check("main: arka planda pencere `focus()` çağrısı yok", !/\bwin\.focus\(\)|\bmainWindow\.focus\(\)/.test(main));
check(
  "tabs: odak yalnızca pencere aktifken ve menü kapalıyken verilir",
  tabs.includes("if (focus && keep.has(focus) && !request?.overlay && win.isFocused())"),
);
check(
  "tabs: zaten odaklı sayfaya koşulsuz focus() yok",
  tabs.includes("if (!target.isFocused?.()) target.focus();") && (tabs.match(/\.focus\(\)/g) || []).length === 1,
  JSON.stringify((tabs.match(/\.focus\(\)/g) || []).length),
);

/* ------------------------------------------------------------------ */
/* 3 · Arayüz köprüsü                                                 */
/* ------------------------------------------------------------------ */

check("köprü: olay adı sabiti", bridge.includes('export const HTML_FULLSCREEN_EVENT = "html-fullscreen-change";'));
check("köprü: `onHtmlFullscreen` yardımcısı", /export function onHtmlFullscreen\(handler: \(event: HtmlFullscreenEvent\) => void\)/.test(bridge));
check("köprü: olay `onEvent` üzerinden dinlenir", /return onEvent<HtmlFullscreenEvent>\(HTML_FULLSCREEN_EVENT, handler\);/.test(bridge));

/* ------------------------------------------------------------------ */
/* 4 · Arayüz: çubuklar gizlenir                                      */
/* ------------------------------------------------------------------ */

check("App: tam ekran durumu tutulur", app.includes("const [htmlFullscreen, setHtmlFullscreen] = useState(false);"));
check("App: olay aboneliği var", app.includes("onHtmlFullscreen((event) => {") && app.includes("setHtmlFullscreen(Boolean(event?.fullscreen))"));
check("App: kenar çubuğu gizlenir", /const sidebarVisible =\s*[^;]*&& !htmlFullscreen && !compact;/.test(app));
check("App: sekme şeridi gizlenir (üst)", app.includes("{tabBarFirst && !htmlFullscreen && !compact && tabStrip}"));
check("App: sekme şeridi gizlenir (alt/yan)", app.includes("{!tabBarFirst && !htmlFullscreen && !compact && tabStrip}"));
check("App: araç çubuğu gizlenir (üst)", app.includes("{(toolbarTop || compact) && !htmlFullscreen && toolbar}"));
check("App: araç çubuğu gizlenir (alt)", app.includes("{!toolbarTop && !compact && !htmlFullscreen && toolbar}"));
check("App: mobil gezinti çubuğu da gizlenir", app.includes("{compact && !htmlFullscreen && mobileNav}"));
check(
  "App: dolgu/boşluk sıfırlanır",
  app.includes('htmlFullscreen ? "gap-0 p-0" : compact ? "gap-0 p-0" : "gap-2 p-2"'),
);
check("App: köşe yuvarlaması kalkar", app.includes('htmlFullscreen || compact ? "rounded-none" : "rounded-2xl"'));
check("App: yan paneller gizlenir", app.includes("{coBrowseOpen && !htmlFullscreen &&") && app.includes("{aiOpen && !htmlFullscreen && !isMobileShell &&"));
check("App: AI paneli alt webview olarak yerleştirilmez", app.includes("if (stage.panel && !htmlFullscreen)"));
check(
  "App: yerleşim senkronu tam ekranda yeniden ölçer",
  /wakeNonce,\s*htmlFullscreen,/.test(app) && /internalActive,/.test(app),
);

/* ------------------------------------------------------------------ */
/* 5 · DOM'da `hidden` ile gerçekten gizlendi mi?                     */
/* ------------------------------------------------------------------ */

/* Çubuklar koşullu render ile DOM'dan tamamen kalkar (CSS ile gizlenmez):
 * `hidden` sınıfı kullanılsaydı çubuk yer kaplamaya devam ederdi. */
check(
  "App: gizleme koşullu render ile (yer kaplayan kalıntı yok)",
  !/htmlFullscreen\s*\?\s*"[^"]*hidden/.test(app),
);
check(
  "App: sekme şeridi ve araç çubuğu yalnızca iki yerde basılır",
  (app.match(/!htmlFullscreen && !compact && tabStrip\}/g) || []).length === 2 &&
    (app.match(/!htmlFullscreen && toolbar\}/g) || []).length === 2,
);

/* ------------------------------------------------------------------ */
/* Rapor                                                              */
/* ------------------------------------------------------------------ */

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
