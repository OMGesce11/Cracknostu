/**
 * RAM / medya testleri — üç optimizasyonun sözleşmesi.
 *
 * 1. **Kesintisiz oynatma**
 *    - Rust alt webview oluştururken `media-playback-requires-user-gesture`
 *      kapatılır, MediaStream + MediaSource açılır (`media.rs`).
 *    - Windows eşdeğeri `--autoplay-policy=no-user-gesture-required`.
 *    - `location.js` sarmalayıcıları özgün fonksiyonu `apply(this, arguments)`
 *      ile çağırır, **dönüş değerini birebir** korur ve adres bildirimini
 *      `setTimeout(…, 0)` ile asenkron yapar.
 * 2. **Video tamponu temizliği YOK (bilinçli geri alma)**
 *    - Ekran dışı videoların tamponlarını boşaltan `media.js` betiği Shorts
 *      oynatıcısını bozduğu için **tamamen kaldırıldı**. Burada hiçbir betiğin
 *      `<video>` / `MediaSource` / oynatma durumuna dokunmadığı kilitlenir.
 * 3. **Akıllı RAM Tasarrufu**
 *    - 5 dakika arka planda kalan sekme uyutulur: webview kapatılır, kaydırma
 *      konumu saklanır, sekmeye dönüldüğü an geri yüklenir.
 *    - Ayarlar → Performans anahtarı varsayılan olarak **açık**.
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");
const require = createRequire(import.meta.url);

const mediaRs = read("src-tauri", "src", "media.rs");
const scriptsDir = path.join(root, "src-tauri", "scripts");
const scriptNames = fs.readdirSync(scriptsDir).filter((name) => name.endsWith(".js"));
const scriptText = (name) => fs.readFileSync(path.join(scriptsDir, name), "utf8");
const hasMediaJs = fs.existsSync(path.join(scriptsDir, "media.js"));
const locationJs = read("src-tauri", "scripts", "location.js");
const browserRs = read("src-tauri", "src", "browser.rs");
const stateRs = read("src-tauri", "src", "state.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const cargo = read("src-tauri", "Cargo.toml");
const conf = read("src-tauri", "tauri.conf.json");
const bridgeTs = read("src", "lib", "bridge.ts");
const hookTs = read("src", "hooks", "useBrowser.ts");
const appTsx = read("src", "App.tsx");
const turboTs = read("src", "lib", "turbo.ts");
const panelTsx = read("src", "components", "PerformancePanel.tsx");
const tabStripTsx = read("src", "components", "TabStrip.tsx");
const pkg = JSON.parse(read("package.json"));
const readme = read("README.md");

/* ------------------------------ saf mantık ------------------------------ */

const bundle = await build({
  entryPoints: [path.join(root, "src", "lib", "memory.ts")],
  bundle: true,
  write: false,
  platform: "node",
  format: "cjs",
  logLevel: "silent",
});

const moduleFile = path.join(root, "node_modules", ".cache-memory.cjs");
fs.writeFileSync(moduleFile, bundle.outputFiles[0].text);
const memory = require(moduleFile);

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

/* --------------------------- 1) otomatik oynatma --------------------------- */

check(
  "Cargo: WebKitGTK bağımlılığı yalnızca Linux'ta",
  /\[target\.'cfg\(target_os = "linux"\)'\.dependencies\][\s\S]{0,160}webkit2gtk/.test(cargo),
);
check(
  "Cargo: WebKitGTK 2.0 serisi + v2_40 bayrağı",
  /webkit2gtk = \{ version = "2", features = \["v2_40"\] \}/.test(cargo),
);
check(
  "media.rs: media-playback-requires-user-gesture KAPALI",
  mediaRs.includes("set_media_playback_requires_user_gesture(false)"),
);
check("media.rs: enable-media-stream AÇIK", mediaRs.includes("set_enable_media_stream(true)"));
check("media.rs: enable-mediasource AÇIK", mediaRs.includes("set_enable_mediasource(true)"));
check("media.rs: satır içi oynatma", mediaRs.includes("set_media_playback_allows_inline(true)"));
check(
  "media.rs: ayarlar platform webview'inden uygulanır",
  mediaRs.includes("webview.with_webview(") && mediaRs.includes("handle.inner()"),
);
check("media.rs: hata olsa bile sekme açılır", mediaRs.includes("let _ = webview.with_webview("));
check(
  "browser.rs: her alt webview'e medya ayarı uygulanır",
  /let child = window\s*\.add_child\([\s\S]{0,400}media::apply_autoplay\(&child\);/.test(browserRs),
);
check(
  "tauri.conf: Windows autoplay politikası",
  conf.includes("--autoplay-policy=no-user-gesture-required"),
);

/* ------------------- 1b) location.js: asenkron + dönüş değeri ------------------- */

let locationValid = true;
try {
  new vm.Script(locationJs, { filename: "location.js" });
} catch (error) {
  locationValid = false;
}
check("location.js: geçerli JavaScript", locationValid);
check(
  "location.js: özgün fonksiyon apply(this, arguments) ile çağrılır",
  locationJs.includes("nativePush.apply(this, arguments)") &&
    locationJs.includes("nativeReplace.apply(this, arguments)"),
);
check(
  "location.js: dönüş değeri birebir korunur",
  /var result = nativePush\.apply\(this, arguments\);[\s\S]{0,200}return result;/.test(locationJs) &&
    /var result = nativeReplace\.apply\(this, arguments\);[\s\S]{0,200}return result;/.test(locationJs),
);
check(
  "location.js: bildirim setTimeout(…, 0) ile asenkron",
  /setTimeout\(function \(\) \{[\s\S]{0,300}record\(mode\);[\s\S]{0,300}\}, 0\);/.test(locationJs),
);
check(
  "location.js: sarmalayıcı içinde senkron iş yok",
  !/history\.pushState = function \(\) \{[\s\S]{0,240}(pushEntry|record)\(/.test(locationJs),
);
check("location.js: popstate işleyicisi de ertelenir", /function onPop\(\) \{\s*setTimeout\(/.test(locationJs));
check("location.js: yığın 200 girdiyle sınırlı", locationJs.includes("MAX_ENTRIES = 200"));
check("location.js: iframe kilidi korunur", locationJs.includes("if (window.top !== window) return;"));

/* ------------- 2) video tamponu temizliği kaldırıldı ------------- */
// Kullanıcı geri bildirimi: bu betik YouTube Shorts'ta kaydırılan videoların
// açılmamasına yol açtı. Dosya silindi; hiçbir enjeksiyon kalmadı.

check("video temizliği: media.js dosyası silindi", !hasMediaJs);
check(
  "video temizliği: media.rs'te yordam kalmadı",
  !mediaRs.includes("CLEANUP_SCRIPT") && !/include_str!\([^)]*media\.js/.test(mediaRs),
);
check(
  "video temizliği: browser.rs enjeksiyonu kaldırıldı",
  !browserRs.includes("CLEANUP_SCRIPT") && !/initialization_script\(\s*media/.test(browserRs),
);
check(
  "video temizliği: adres betiği enjeksiyonu korunur",
  browserRs.includes(".initialization_script(location::SCRIPT)"),
);
check(
  "video temizliği: hiçbir sayfa betiği <video>/MediaSource'a dokunmaz",
  scriptNames.every(
    (name) =>
      !/HTMLVideoElement|MediaSource|SourceBuffer|preload\s*=\s*["']none["']/.test(scriptText(name)),
  ),
);
check(
  "video temizliği: media.rs neden kaldırıldığını belgeler",
  mediaRs.includes("Shorts") && /kaldırıldı/.test(mediaRs),
);

/* ---------------------- 3) akıllı sekme uyutma ---------------------- */

check("memory.ts: varsayılan eşik 5 dakika", memory.SLEEP_AFTER_MS === 300_000);
check("memory.ts: tarama 30 saniye", memory.SLEEP_SWEEP_MS === 30_000);
check(
  "memory.ts: karar eşiği aşınca uyutur",
  memory.shouldHibernate({
    url: "https://a.test/",
    loading: false,
    sleeping: false,
    active: false,
    visible: false,
    backgroundFor: 300_000,
  }) === true,
);
check(
  "memory.ts: etkin sekme uyutulmaz",
  memory.shouldHibernate({
    url: "https://a.test/",
    loading: false,
    sleeping: false,
    active: true,
    visible: false,
    backgroundFor: 900_000,
  }) === false,
);
check("memory.ts: kasa adresi uyutulmaz", memory.isSleepableUrl("vault://localhost/1/index.html") === false);
check("memory.ts: eşik 1 dk altına inmez", memory.normalizeSleepAfter(1) === 60_000);
check("memory.ts: etiket 'dakika'", memory.sleepAfterLabel(300_000) === "5 dakika");

check("state.rs: kaydırma konumu saklanır", stateRs.includes("sleep_offsets: Mutex<HashMap<String, f64>>"));
check(
  "state.rs: konum bir kez okunur (take)",
  stateRs.includes("pub fn take_sleep_offset") && stateRs.includes("remove(label)"),
);
check("browser.rs: tab_hibernate komutu", /pub async fn tab_hibernate\(/.test(browserRs));
check("browser.rs: oynatma sürerken uyutulmaz", browserRs.includes("if value") && browserRs.includes("return Ok(false)"));
check(
  "browser.rs: uyku öncesi kaydırma konumu okunur",
  browserRs.includes("window.scrollY || window.pageYOffset"),
);
check("browser.rs: webview kapatılır", /state\.set_sleep_offset\([\s\S]{0,200}close_child_webview\(&app, &label\)/.test(browserRs));
check("browser.rs: uyanınca konum geri yüklenir", browserRs.includes("take_sleep_offset(webview.label())"));
check("browser.rs: kalıcı kapanışta kayıt silinir", browserRs.includes("state.forget_sleep_offset(&label)"));
check("lib.rs: komut kayıtlı", libRs.includes("browser::tab_hibernate"));

check(
  "köprü: hibernateTab",
  bridgeTs.includes("export async function hibernateTab") && bridgeTs.includes('invoke<boolean>("tab_hibernate"'),
);
check("hook: sleeping alanı", /sleeping: boolean;/.test(hookTs));
check("hook: sleep/wake eylemleri", hookTs.includes('{ type: "sleep"; id: string }') && hookTs.includes('{ type: "wake"; id: string }'));
check("hook: yeni gezinme sekmeyi uyandırır", /sleeping: false,/.test(hookTs));
check(
  "App: tarama döngüsü",
  /window\.setInterval\(sweep, SLEEP_SWEEP_MS\)/.test(appTsx) && appTsx.includes("shouldHibernate("),
);
check(
  "App: görünür uyuyan sekme anında uyanır",
  /visibleTabs\.filter\(\(tab\) => tab\.sleeping\)[\s\S]{0,600}wakeTab\(tab\.id\)/.test(appTsx),
);
check(
  "App: uyandırma panel eşitlemesini zorlar (wakeNonce)",
  appTsx.includes("setWakeNonce") && /aiLabel,\s*wakeNonce,/.test(appTsx),
);
check(
  "App: masaüstünde etkin sekmede yer tutucu kart yok",
  // Sayfa yüklüyken masaüstünde yalnızca boş zemin çizilir; URL kartı
  // (WebStage) yalnızca tarayıcı önizlemesinde kalır.
  /isTauriRuntime \? \(\s*<div className="h-full w-full bg-content"/.test(appTsx) &&
    (appTsx.match(/data-stage-surface/g) ?? []).length === 1 &&
    (appTsx.match(/data-pane-surface/g) ?? []).length === 1,
);
check(
  "hook: etkin sekme uyku isteğini reddeder",
  /case "sleep":[\s\S]{0,300}action\.id === state\.activeId\) return state;/.test(hookTs),
);
check("App: webview kapandıktan sonra durum işaretlenir", /hibernateTab\(tab\.label\)\.then\(\(slept\) => \{[\s\S]{0,600}sleepTab\(tab\.id\)/.test(appTsx));
check("App: yenile uyuyan sekmeyi uyandırır", /if \(activeTab\.sleeping\) \{\s*wakeActiveTab\(\);/.test(appTsx));

check("turbo.ts: ayar alanları", turboTs.includes("sleepTabs: boolean") && turboTs.includes("sleepAfterMs: number"));
check("turbo.ts: varsayılan açık", /sleepTabs: true,/.test(turboTs) && /sleepAfterMs: 5 \* 60 \* 1000,/.test(turboTs));
check("turbo.ts: özet satırı", turboTs.includes("RAM tasarrufu"));
check(
  "panel: 'Akıllı RAM Tasarrufu (Arka Plan Sekmelerini Uyut)'",
  panelTsx.includes("Akıllı RAM Tasarrufu (Arka Plan Sekmelerini Uyut)"),
);
check("panel: anahtar ayara bağlı", panelTsx.includes("onSettings({ sleepTabs: value })"));
check("sekme şeridi: uyku göstergesi", tabStripTsx.includes("data-tab-sleeping"));

/* --------------------- her site için geçerli mi? --------------------- */
// Bu optimizasyonlar tek bir siteye özel **değildir**: alt webview oluşturan
// tek yol `create_tab_webview` olduğu için medya ayarları ve iki betik her
// sekmeye, her adrese uygulanır. Burada "adres/alan adı koşulu yok" kilitlenir.

check("evrensel: medya ayarı her sekme webview'inde uygulanır", browserRs.split("media::apply_autoplay").length === 2);
check(
  "evrensel: apply_autoplay adres/alan adına bakmaz",
  !/if\s+[^\n]*(host|youtube|google)[^\n]*\{[\s\S]{0,120}media::apply_autoplay/.test(browserRs),
);
check(
  "evrensel: adres betiği her webview'e enjekte edilir (site koşulu yok)",
  /let builder = WebviewBuilder::new[\s\S]{0,1200}initialization_script\(location::SCRIPT\)/.test(
    browserRs,
  ),
);
check(
  "evrensel: adres betiğinde alan adı listesi yok",
  !/youtube\.com|googlevideo|instagram\.com|tiktok\.com|facebook\.com/i.test(locationJs),
);
check(
  "evrensel: adres betiği adresi süzmez (hostname kontrolü yok)",
  !/location\.hostname|location\.host\b/.test(locationJs),
);
check(
  "evrensel: adres takibi standart olaylarla çalışır (site bağımsız)",
  locationJs.includes("history.pushState = function") &&
    locationJs.includes("history.replaceState = function") &&
    locationJs.includes('"popstate"') &&
    locationJs.includes('"hashchange"'),
);
check(
  "evrensel: YouTube olayları yalnızca EK dinleyici",
  /\["yt-navigate-finish", "yt-page-data-updated", "spfdone"\]\.forEach/.test(locationJs) &&
    locationJs.indexOf('"popstate"') < locationJs.indexOf('"yt-navigate-finish"'),
);
check(
  "evrensel: hiçbir betik <video> oynatmayı ele geçirmez",
  scriptNames.every((name) => !/HTMLVideoElement|MediaSource|SourceBuffer/.test(scriptText(name))),
);

/* ------------------------------- test ağı ------------------------------- */

check(
  "npm: memory testi test:logic zincirinde",
  pkg.scripts["test:logic"].includes("src/lib/memory.test.ts"),
);
check("npm: test:memory betiği", pkg.scripts["test:memory"] === "node scripts/test-memory.mjs");
check("npm: npm test zincirine bağlı", pkg.scripts.test.includes("npm run test:memory"));
check("belge: README ADIM 19", readme.includes("ADIM 19"));

/* --------------------------------- özet --------------------------------- */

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
fs.rmSync(moduleFile, { force: true });
process.exit(passed === results.length ? 0 : 1);
