/**
 * ADIM 14 — performans ve medya güvenliği sözleşmesi.
 *
 * Kilitlenen davranışlar:
 *
 *  1. **Sıfır gecikmeli ağ katmanı.** Kalkan kural tablosu bellek içi
 *     `HashSet`/`HashMap` ile bir kez kurulur; her istekte dizi taraması,
 *     kilit, dosya okuma veya ağ beklemesi yok. Sondalar (DNS/TCP) ayrı
 *     bloklayıcı iş parçacığında koşar, yürütücüyü bekletmez.
 *  2. **Medya asla engellenmez.** `googlevideo`, `ytimg`, `ggpht`,
 *     `googleapis`, `cloudfront`, `akamaihd` alan adları ve `.m3u8`, `.mpd`,
 *     `.m4s`, `.mp4`, `.webm` dosyaları engel listesinin dışındadır.
 *  3. **Hatasız başlangıç betikleri.** Her enjekte betik tek IIFE + `try/catch`
 *     içindedir; DOM işleri `requestIdleCallback` (yoksa
 *     `DOMContentLoaded`/`setTimeout`) ile ertelenir.
 *  4. **Oynatıcıya dokunulmaz.** Hiçbir betik `HTMLVideoElement`/
 *     `MediaSource` prototipini yamamaz.
 *  5. **Donanım hızlandırma.** GPU'yu kapatan ortam değişkenleri temizlenir,
 *     WebView2 GPU bayrakları açıktır, `--disable-gpu` hiçbir yerde yoktur.
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), "utf8");

const results = [];
const check = (name, condition, extra = "") => results.push([Boolean(condition), name, extra]);

const shieldRs = read("src-tauri", "src", "shield.rs");
const turboRs = read("src-tauri", "src", "turbo.rs");
const libRs = read("src-tauri", "src", "lib.rs");
const conf = JSON.parse(read("src-tauri", "tauri.conf.json"));

const turboJs = read("src-tauri", "scripts", "turbo.js");
const shieldJs = read("src-tauri", "scripts", "shield_guard.js");
const recoveryJs = read("src-tauri", "scripts", "recovery.js");

/* ------------------------------------------------------------------ */
/* 1 · Bellek içi, sıfır gecikmeli kural tablosu                       */
/* ------------------------------------------------------------------ */

check("Kalkan: kurallar `OnceLock` ile bir kez kurulur", /OnceLock<HashMap<&'static str, &'static str>>/.test(shieldRs));
check("Kalkan: korunan liste `HashSet`", /OnceLock<HashSet<&'static str>>/.test(shieldRs));
check("Kalkan: etiket sonekleriyle karma arama", /fn suffixes\(host: &str\)/.test(shieldRs));
check(
  "Kalkan: sıcak yolda dizi taraması yok",
  !/BLOCKLIST\s*\.iter\(\)\s*\.find/.test(shieldRs),
  "eski `BLOCKLIST.iter().find(...)` kaldırılmalı",
);
check(
  "Kalkan: geçici iterator yerel değişkene alınır (E0597)",
  /let found = suffixes\(&host\)\.find_map\(\|candidate\| map\.get\(candidate\)\.copied\(\)\);/.test(shieldRs) &&
    /let found = suffixes[\s\S]{0,160}?;\s*\n\s*found\s*\n\}/.test(shieldRs),
);
check("Kalkan: kategori araması sonek üzerinden", /suffixes\(&host\)\.find_map\(\|candidate\| map\.get\(candidate\)\.copied\(\)\)/.test(shieldRs));
check(
  "Kalkan: kategori fonksiyonu ağ/disk beklemez",
  !/fn category_for_host[\s\S]{0,900}?(TcpStream|read_to_string|Mutex|std::fs::)/.test(shieldRs),
);

check("Rust: gözcü sondası ayrı iş parçacığında", (turboRs.match(/spawn_blocking\(move \|\| probe\(/g) || []).length >= 3);
check(
  "Rust: gözcü yürütücüsü sondayı beklemez (arm)",
  /let result = match tauri::async_runtime::spawn_blocking\(move \|\| probe\(&probe_url\)\)\.await/.test(turboRs),
);

const extRs = read("src-tauri", "src", "extensions.rs");
check("Eklentiler: liste bellekte tutulur (gezinmede disk yok)", /static STORE_CACHE: Mutex<Option<Store>>/.test(extRs));
check("Eklentiler: betik gövdeleri bellekte", /static SCRIPT_CACHE: Mutex<Option<HashMap<String, String>>>/.test(extRs));
check("Eklentiler: yazma/silme önbelleği geçersiz kılar", /fn invalidate\(\)/.test(extRs) && /invalidate\(\);/.test(extRs));
check("Eklentiler: betikler try/catch ile sarılır", /catch \(error\)/.test(extRs));
check(
  "Eklentiler: konsola hata basılmaz",
  !/console\.(warn|error)\(/.test(extRs) && /__cnExtErrors/.test(extRs),
);

/* ------------------------------------------------------------------ */
/* 2 · Medya ve akış asla engellenmez                                  */
/* ------------------------------------------------------------------ */

for (const host of ["cloudfront.net", "akamaihd.net", "akamaized.net", "fastly.net", "mux.com", "googlevideo.com", "ytimg.com", "ggpht.com", "googleapis.com"]) {
  check(`Kalkan (Rust): korunan medya alan adı — ${host}`, shieldRs.includes(`"${host}"`));
}
for (const ext of ["m3u8", "mpd", "m4s", "mp4", "webm"]) {
  check(`Kalkan (Rust): medya uzantısı — .${ext}`, shieldRs.includes(`"${ext}"`));
}
check("Kalkan: `is_media_url` sözleşmesi", /pub fn is_media_url\(url: &str\) -> bool/.test(shieldRs));
check("Kalkan: sorgu dizesi yok sayılır", /lower\.split\(\['\?', '#'\]\)/.test(shieldRs));

for (const host of ["cloudfront.net", "akamaihd.net", "akamaized.net", "mux.com"]) {
  check(`turbo.js: medya CDN'i — ${host}`, turboJs.includes(`"${host}"`));
}
check("turbo.js: medya uzantısı koruması", /var MEDIA_EXT_RE =[\s\S]{0,220}m3u8[\s\S]{0,220}mpd/.test(turboJs));
check(
  "turbo.js: uzantı, alan adından önce denenir",
  /function protectedHost\(value\) \{[\s\S]{0,400}?if \(MEDIA_EXT_RE\.test\(raw\)\) return true;[\s\S]{0,200}?for \(var m = 0;/.test(turboJs),
);
check("turbo.js: `shouldBlock` API'si gerçek kararı verir", /shouldBlock: shouldBlock,/.test(turboJs));

check("shield_guard.js: medya uzantısı koruması", /var MEDIA_EXT_RE =[\s\S]{0,160}m3u8/.test(shieldJs));
check("shield_guard.js: medya URL'si engellenmez", /if \(isMediaUrl\(value\)\) return false;/.test(shieldJs));
check("shield_guard.js: korunan liste Rust'tan gelir", shieldJs.includes("__CN_PROTECTED__"));

/* ------------------------------------------------------------------ */
/* 3 · Hatasız, ertelenmiş başlangıç betikleri                         */
/* ------------------------------------------------------------------ */

const scripts = ["turbo.js", "recovery.js", "shield_guard.js", "zapper.js", "editor.js", "find.js", "reader.js", "cursors.js", "vault_capture.js"];
for (const name of scripts) {
  const source = read("src-tauri", "scripts", name);
  check(`${name}: try/catch korumalı`, /try \{/.test(source) && /\} catch \(/.test(source));
}

check("turbo.js: DOM işleri boşta çalışır", /later\(cleanDom\);/.test(turboJs) && /later\(observeResources\);/.test(turboJs));
check("turbo.js: `requestIdleCallback` kullanılır", /typeof requestIdleCallback === "function"/.test(turboJs));
check(
  "turbo.js: DOMContentLoaded'da ağır iş yok",
  !/document\.addEventListener\("DOMContentLoaded", cleanDom/.test(turboJs),
);
check("cursors.js: katman boşta kurulur", /later\(\(\) => \{\s*mount\(\);/.test(read("src-tauri", "scripts", "cursors.js")));
check("recovery.js: algılama hataları yutulur", /algılama başarısız: sayfaya dokunulmaz/.test(recoveryJs));

/* Enjekte edilen tüm betik ve eklentiler: oynatıcı prototipleri yamalanmaz */
const scriptDir = path.join(root, "src-tauri", "scripts");
const allJs = [];
const walk = (dir) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name.endsWith(".js")) allJs.push([path.relative(root, full), fs.readFileSync(full, "utf8")]);
  }
};
walk(scriptDir);

for (const pattern of [/HTMLVideoElement\.prototype/g, /MediaSource\.prototype/g, /window\.MediaSource\s*=/g, /HTMLMediaElement\.prototype/g]) {
  const hits = allJs.filter(([, source]) => pattern.test(source)).map(([name]) => name);
  check(`Oynatıcı prototipi yamalanmaz — ${pattern}`, hits.length === 0, hits.join(", "));
}

/* ------------------------------------------------------------------ */
/* 4 · Donanım hızlandırma                                             */
/* ------------------------------------------------------------------ */

check("lib.rs: GPU ayarı webview'den önce", /fn run\(\) \{\s*\n\s*\/\/[^\n]*\n\s*tune_graphics\(\);/.test(libRs));
check("lib.rs: compositing kapatan değişken temizlenir", /WEBKIT_DISABLE_COMPOSITING_MODE/.test(libRs));
check("lib.rs: yazılım OpenGL zorlaması kaldırılır", /LIBGL_ALWAYS_SOFTWARE/.test(libRs));
check("lib.rs: `--disable-gpu` yok", !/--disable-gpu/.test(libRs));

const win = (conf.app?.windows || [])[0] || {};
const args = String(win.additionalBrowserArgs || "");
check("tauri.conf: WebView2 GPU bayrakları", args.includes("--enable-gpu-rasterization") && args.includes("--ignore-gpu-blocklist"));
check("tauri.conf: donanımsal video kod çözme", args.includes("--enable-accelerated-video-decode"));
check("tauri.conf: GPU kapatılmıyor", !args.includes("--disable-gpu"));
check("tauri.conf: varsayılan WebView2 bayrakları korunur", args.includes("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection"));

/* ------------------------------------------------------------------ */
/* Rapor                                                               */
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
